// Borrows one GPU from RainbowMiner while the vision model runs, then hands it back.
//
// RainbowMiner has no per-card API, but it re-reads Config/config.txt every cycle (~60 s) and
// restarts its miners when ExcludeDeviceName changes. So: write the card into ExcludeDeviceName,
// wait until nvidia-smi shows the card idle, run the model, and restore the config after a hold
// period so several boxes in a row do not bounce the miner each time.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const CONFIG = process.env.MINER_CONFIG || "";           // RainbowMiner config.txt (bind-mounted rw); empty = feature off
const GPU_NAME = process.env.VISION_GPU_NAME || "GPU#02"; // RainbowMiner's name for the card
const GPU_UUID = process.env.VISION_GPU_UUID || "";       // nvidia-smi id of the same card
const HOLD_MS = (Number(process.env.GPU_HOLD_SECONDS) || 420) * 1000;
const WAIT_MS = (Number(process.env.GPU_WAIT_SECONDS) || 100) * 1000;
const BUSY_MIB = Number(process.env.GPU_BUSY_MIB) || 600; // memory.used above this = someone is on the card
const STATE = path.join(path.dirname(process.env.DB_PATH || "/data/medicine.db"), "gpu-borrow.json");

// ---- pure helpers (tested) ----
const BOM = "\uFEFF";

/** Parse config.txt (tolerates a UTF-8 BOM). Returns { bom, json }. */
export function parseConfig(text) {
  const bom = text.startsWith(BOM);
  return { bom, json: JSON.parse(bom ? text.slice(1) : text) };
}

const listOf = (v) =>
  Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean) : String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Config text with `name` added to ExcludeDeviceName. Returns { text, previous, changed }. */
export function withExclusion(text, name) {
  const { bom, json } = parseConfig(text);
  const previous = json.ExcludeDeviceName ?? "";
  const list = listOf(previous);
  if (list.includes(name)) return { text, previous, changed: false };
  json.ExcludeDeviceName = [...list, name].join(",");
  return { text: (bom ? BOM : "") + JSON.stringify(json, null, 2) + "\n", previous, changed: true };
}

/** Config text with `name` removed from ExcludeDeviceName (other entries kept). */
export function withoutExclusion(text, name) {
  const { bom, json } = parseConfig(text);
  const list = listOf(json.ExcludeDeviceName);
  if (!list.includes(name)) return { text, changed: false };
  json.ExcludeDeviceName = list.filter((n) => n !== name).join(",");
  return { text: (bom ? BOM : "") + JSON.stringify(json, null, 2) + "\n", changed: true };
}

/** nvidia-smi "memory.used, utilization.gpu" line → { usedMiB, util }. */
export function parseSmi(out) {
  const m = String(out).trim().split(/\s*,\s*/);
  const usedMiB = Number(m[0]);
  const util = Number(m[1]);
  if (!Number.isFinite(usedMiB)) return null;
  return { usedMiB, util: Number.isFinite(util) ? util : null };
}

// ---- runtime ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function smi() {
  return new Promise((resolve) => {
    const args = ["--query-gpu=memory.used,utilization.gpu", "--format=csv,noheader,nounits"];
    if (GPU_UUID) args.push(`--id=${GPU_UUID}`);
    execFile("nvidia-smi", args, { timeout: 8000 }, (err, stdout) => resolve(err ? null : parseSmi(stdout)));
  });
}

let smiAvailable = null;
async function gpuState() {
  const s = await smi();
  if (smiAvailable === null) {
    smiAvailable = !!s;
    if (!s) console.log("gpu: nvidia-smi not usable in this container — will wait a fixed grace period instead of watching the card");
  }
  return s;
}

const BACKUP = path.join(path.dirname(STATE), "miner-config.backup.txt");
const readConfig = () => fs.readFileSync(CONFIG, "utf8");
// In place (not rename): RainbowMiner watches the file's LastWriteTime, and a bind-mounted file cannot be renamed over.
const writeConfig = (text) => fs.writeFileSync(CONFIG, text);

const loadState = () => {
  try {
    return JSON.parse(fs.readFileSync(STATE, "utf8"));
  } catch {
    return null;
  }
};
const saveState = (s) => (s ? fs.writeFileSync(STATE, JSON.stringify(s)) : fs.rmSync(STATE, { force: true }));

export const enabled = () => !!CONFIG && fs.existsSync(CONFIG);

let held = false; // our exclusion is currently in the config
let releaseTimer = null;
let lastUse = 0;
let queue = Promise.resolve();

function exclude() {
  const before = readConfig();
  if (!fs.existsSync(BACKUP)) fs.writeFileSync(BACKUP, before); // one-time copy of the original, in /data
  const { text, changed } = withExclusion(before, GPU_NAME);
  if (changed) {
    writeConfig(text);
    saveState({ excludedAt: new Date().toISOString(), name: GPU_NAME });
    console.log(`gpu: asked RainbowMiner to leave ${GPU_NAME}`);
  }
  held = true;
  return changed;
}

function restore() {
  try {
    const { text, changed } = withoutExclusion(readConfig(), GPU_NAME);
    if (changed) writeConfig(text);
    console.log(`gpu: ${GPU_NAME} handed back to RainbowMiner`);
  } catch (e) {
    console.error("gpu: could not restore miner config:", e.message);
  }
  saveState(null);
  held = false;
}

function scheduleRelease() {
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    if (Date.now() - lastUse >= HOLD_MS - 1000) restore();
    else scheduleRelease();
  }, HOLD_MS);
  releaseTimer.unref?.();
}

/**
 * Make the card available. Calls onProgress({ phase, waitedMs, gpu }) while waiting.
 * Resolves with { mode: "gpu" | "gpu-busy" | "none" }; never rejects because of the miner —
 * if the card does not free up in time we go ahead anyway (Ollama copes with a shared card).
 */
export function acquire(onProgress = () => {}) {
  const run = async () => {
    lastUse = Date.now();
    if (!enabled()) return { mode: "none" };
    const wasHeld = held;
    try {
      exclude();
    } catch (e) {
      console.error("gpu: cannot edit miner config:", e.message);
      return { mode: "none" };
    }
    scheduleRelease();
    if (wasHeld) return { mode: "gpu" };

    const start = Date.now();
    let mode = "gpu-busy";
    while (Date.now() - start < WAIT_MS) {
      const gpu = await gpuState();
      if (gpu === null && smiAvailable === false) {
        // cannot observe the card: give the miner one full cycle plus restart time
        onProgress({ phase: "gpu", waitedMs: Date.now() - start, gpu: null });
        await sleep(Math.max(0, 75000 - (Date.now() - start)));
        mode = "gpu";
        break;
      }
      if (gpu && gpu.usedMiB < BUSY_MIB) {
        mode = "gpu";
        break;
      }
      onProgress({ phase: "gpu", waitedMs: Date.now() - start, gpu });
      await sleep(3000);
    }
    lastUse = Date.now();
    return { mode };
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/** Mark the card as still in use (extends the hold). */
export const touch = () => {
  lastUse = Date.now();
  if (held) scheduleRelease();
};

export const status = () => ({ enabled: enabled(), gpuName: GPU_NAME, held, holdSeconds: HOLD_MS / 1000, smi: smiAvailable });

/** On startup: undo an exclusion left behind by a crash. */
export function recoverOnStart() {
  if (!enabled()) return;
  const s = loadState();
  if (!s?.name) return;
  // A previous run (restart, crash) left the card excluded. Keep holding it for one hold period
  // rather than bouncing the miner twice; the timer hands it back if nobody uses it.
  console.log("gpu: previous run still held the card — keeping it for one hold period");
  held = true;
  lastUse = Date.now();
  scheduleRelease();
}

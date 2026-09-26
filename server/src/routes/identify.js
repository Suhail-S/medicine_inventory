// Photos of a box → barcode(s), product match, expiry and product fields — as a background job the
// phone polls, because borrowing the GPU from the miner can take a minute.
import { Router, json } from "express";
import * as vision from "../vision.js";
import * as gpu from "../gpu-broker.js";
import { decodeImage } from "../decode.js";
import { classifyScan } from "../gs1.js";
import { findProductByCode, productSummary, activeUnits, addBarcode, barcodesFor } from "../db.js";
import { saveImage, hasImage } from "../images.js";
import { dateOrToday } from "../expiry.js";
import { idOf, soonDaysOf } from "./util.js";

export const identify = Router();

const jobs = new Map();
let seq = 0;
const MAX_JOBS = 20;
const MAX_IMAGES = 4;

identify.get("/api/identify/status", async (req, res) => {
  const out = { enabled: vision.enabled(), model: vision.MODEL, gpu: gpu.status() };
  if (vision.enabled() && req.query.probe === "1") out.ollama = await vision.ping();
  res.json(out);
});

const stripDataUrl = (s) => String(s || "").replace(/^data:image\/\w+;base64,/, "");

/**
 * Body: { images: [base64…] (1-4; front, back, barcode close-up), codes: [raw strings decoded on the
 * phone], today, soonDays }. Barcode decoding and the product match never need the model; the model
 * runs only when something is still unknown (product, or its expiry).
 */
identify.post("/api/identify", json({ limit: "24mb" }), (req, res) => {
  const b = req.body || {};
  const images = (Array.isArray(b.images) ? b.images : b.image ? [b.image] : []).map(stripDataUrl).filter((s) => s.length > 100).slice(0, MAX_IMAGES);
  if (!images.length) return res.status(400).json({ error: "no photos" });
  const codes = (Array.isArray(b.codes) ? b.codes : []).map((c) => String(c)).filter(Boolean).slice(0, 8);
  const id = ++seq;
  const job = {
    id,
    state: "queued",
    phase: "queued",
    detail: "",
    startedAt: Date.now(),
    result: null,
    error: null,
    today: dateOrToday(b.today),
    soonDays: soonDaysOf(b.soonDays),
    force: b.forceVision === true,
    decodeOnly: b.decodeOnly === true,
    thumb: typeof b.thumb === "string" && b.thumb.length < 900000 ? b.thumb : null,
  };
  jobs.set(id, job);
  if (jobs.size > MAX_JOBS) jobs.delete(jobs.keys().next().value);
  run(job, images, codes).catch(() => {});
  res.status(202).json({ id });
});

identify.get("/api/identify/:id", (req, res) => {
  const job = jobs.get(idOf(req.params.id));
  if (!job) return res.status(404).json({ error: "job not found" });
  res.setHeader("Cache-Control", "no-store");
  res.json({ id: job.id, state: job.state, phase: job.phase, detail: job.detail, elapsedMs: Date.now() - job.startedAt, result: job.result, error: job.error });
});

/** All distinct codes, most useful first: GS1 (has expiry) > any GTIN > other text. */
function rankCodes(raws, today) {
  const seen = new Map();
  for (const raw of raws) {
    const c = classifyScan(raw, new Date(today + "T12:00:00Z"));
    if (!c || seen.has(c.key14)) continue;
    const rank = c.isGs1 ? 3 : c.key14 && !c.key14.startsWith("raw:") ? 2 : 1;
    seen.set(c.key14, { ...c, rank, raw });
  }
  return [...seen.values()].sort((a, b) => b.rank - a.rank);
}
const codeOut = (c, extra = {}) => ({ key14: c.key14, display: c.display, kind: c.kind, valid: c.valid, isGs1: c.isGs1, ...extra });

/**
 * Photos can catch a neighbouring pack's code. A GS1 code (which carries lot/expiry) is kept only if
 * it agrees with what is printed on the pack the model read: same GTIN, or same lot. Plain retail
 * barcodes carry no pack data and are kept. With nothing printed to compare against, all are kept.
 */
export function consistentCodes(codes, printed) {
  const gtin = printed?.gtin ? printed.gtin.replace(/\D/g, "").padStart(14, "0") : null;
  const lot = printed?.lot ? String(printed.lot).trim().toUpperCase() : null;
  if (!gtin && !lot) return { keep: codes, dropped: [] };
  const keep = [], dropped = [];
  for (const c of codes) {
    if (!c.isGs1) { keep.push(c); continue; }
    const sameGtin = gtin && c.key14 === gtin;
    const sameLot = lot && c.lot && c.lot.toUpperCase() === lot;
    if (sameGtin || sameLot) keep.push(c);
    else dropped.push(c);
  }
  // if nothing matched (e.g. the model misread the digits) keep everything rather than nothing
  return keep.some((c) => c.isGs1) || !dropped.length ? { keep, dropped } : { keep: codes, dropped: [] };
}

async function run(job, images, phoneCodes) {
  const set = (phase, detail = "") => {
    job.state = "running";
    job.phase = phase;
    job.detail = detail;
  };
  try {
    // 1. barcodes: what the phone decoded plus a second pass here
    set("decode", "Looking for barcodes in the photos…");
    const raws = [...phoneCodes];
    for (const img of images) {
      try {
        for (const d of await decodeImage(Buffer.from(img, "base64"))) raws.push(d.raw);
      } catch (e) {
        console.error("decode:", e.message);
      }
    }
    const codes = rankCodes(raws, job.today);
    const code = codes[0] || null;
    // codes of two different packs (different GTIN or lot) in one scan: the printed text must decide
    const gs1Lots = new Set(codes.filter((c) => c.isGs1).map((c) => `${c.key14}|${c.lot || ""}`));
    const ambiguous = gs1Lots.size > 1;
    // a pack can carry two codes (manufacturer + pharmacy sticker): any of them may be the known one
    let product = null;
    for (const c of codes) if ((product = findProductByCode(c.key14))) break;
    const gs1 = code?.isGs1 ? { expiry: code.expiry, expiryPrecision: code.expiryPrecision, lot: code.lot, serial: code.serial } : null;
    const result = {
      decoded: [...new Set(raws)],
      code: code ? codeOut(code) : null,
      codes: codes.filter((c) => !c.key14.startsWith("raw:")).map((c) => codeOut(c)),
      linked: [],
      gs1,
      product: null,
      units: [],
      vision: null,
      unit: gs1?.expiry ? { expiry: gs1.expiry, expiryPrecision: gs1.expiryPrecision, lot: gs1.lot, serial: gs1.serial, source: "gs1" } : null,
      gpuMode: null,
    };
    const linkExtras = () => {
      // known product: link every other GTIN seen on the same pack (e.g. the pharmacy sticker)
      if (!product) return;
      const have = new Set(barcodesFor(product.id).map((b) => b.code14));
      for (const c of result.codes) {
        if (have.has(c.key14)) continue;
        try {
          addBarcode(product.id, { code14: c.key14, display: c.display, kind: c.kind });
          result.linked.push(c.display);
        } catch {
          /* owned by another product: leave it */
        }
      }
    };
    if (product && !ambiguous) linkExtras();

    // 2. the model, only if it can add something: unknown product, known product without an expiry,
    //    or codes of two different packs in the photos (the printed text then decides which is ours)
    result.ambiguous = ambiguous;
    const needVision = !job.decodeOnly && (job.force || !product || !result.unit || ambiguous);
    if (needVision && vision.enabled()) {
      set("gpu", "Asking the miner to free the graphics card…");
      const { mode } = await gpu.acquire(({ waitedMs, gpu: g }) => {
        const s = Math.round(waitedMs / 1000);
        set("gpu", g ? `Waiting for the miner to leave the card (${s}s, ${g.usedMiB} MiB in use)…` : `Waiting for the miner to leave the card (${s}s)…`);
      });
      result.gpuMode = mode;
      if (mode === "gpu-busy") set("model", "The miner did not free the card (it ignores changes during its daily donation window) — reading on the shared card, this takes a few minutes…");
      set("model", "Checking the vision model…");
      await vision.ensureModel(({ pct, status }) => set("model", `Downloading the vision model${pct != null ? ` ${pct}%` : ""} (first time only)… ${status || ""}`));
      gpu.touch();
      set("reading", `Reading the ${images.length > 1 ? "photos" : "photo"}…`);
      const t = Date.now();
      const v = await vision.identify(images, { gtin: code?.display, name: product?.name });
      v.readMs = Date.now() - t;
      v.checks = vision.crossCheck(v, result.decoded);
      result.vision = v;
      gpu.touch();
      // codes from another pack in the photo: drop them, then re-derive product and pack data
      const { keep, dropped } = consistentCodes(codes, { gtin: v.gtin, lot: v.lot });
      if (dropped.length) {
        result.ignoredCodes = dropped.map((c) => ({ display: c.display, lot: c.lot, expiry: c.expiry, reason: "belongs to another pack seen in the photos" }));
        result.codes = keep.filter((c) => !c.key14.startsWith("raw:")).map((c) => codeOut(c));
        result.linked = [];
        const best = keep[0] || null;
        result.code = best ? codeOut(best) : null;
        result.gs1 = best?.isGs1 ? { expiry: best.expiry, expiryPrecision: best.expiryPrecision, lot: best.lot, serial: best.serial } : null;
        result.unit = result.gs1?.expiry ? { ...result.gs1, source: "gs1" } : null;
        product = null;
        for (const c of keep) if ((product = findProductByCode(c.key14))) break;
      }
      // a GTIN printed on the box can match a known product even when no barcode decoded
      if (!product && v.gtin) {
        const c = classifyScan(v.gtin);
        if (c?.key14 && !c.key14.startsWith("raw:")) {
          product = findProductByCode(c.key14);
          if (!result.codes.some((x) => x.key14 === c.key14)) result.codes.push(codeOut(c, { fromPrint: true }));
          if (!result.code) result.code = codeOut(c, { fromPrint: true });
        }
      }
      if (!result.unit && v.expiry) result.unit = { expiry: v.expiry, expiryPrecision: v.expiryPrecision, lot: v.lot, serial: null, source: "vision" };
    }
    if (ambiguous) linkExtras(); // only now, with the foreign codes removed
    if (product && job.thumb && !hasImage(product.id)) {
      try {
        saveImage(product.id, job.thumb);
      } catch (e) {
        console.error("thumb:", e.message);
      }
    }
    if (product) {
      result.product = productSummary(product, job.today, job.soonDays);
      result.units = activeUnits(product.id, job.today, job.soonDays);
    }
    job.result = result;
    job.state = "done";
    job.phase = "done";
    job.detail = "";
  } catch (e) {
    console.error("identify:", e.message);
    job.state = "error";
    job.phase = "error";
    job.error = e.message;
  }
}

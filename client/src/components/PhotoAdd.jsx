import { useEffect, useRef, useState } from "react";
import { S, C, todayKey } from "../theme.js";
import { api } from "../api.js";
import { decodePhoto, downscale, blobToDataUrl } from "../scanner.js";

const STEPS = [
  { key: "front", title: "Front of the box", hint: "The side with the name and strength. Fill the frame, good light." },
  {
    key: "back",
    title: "Back of the box",
    hint: "Where it says what it is for and what is in it. If the back is only a translation of the front, photograph a side panel instead (ingredients, indications). Skip if there is nothing useful.",
  },
  { key: "expiry", title: "Expiry date", hint: "Close-up of the printed EXP / LOT (often on a flap or the bottom)." },
  {
    key: "barcode",
    title: "Barcode printed on the box",
    hint: "Close-up: fill the frame with the striped barcode or the small square code. Some boxes have none of their own — then skip this and use the next step.",
    optional: true,
  },
  {
    key: "sticker",
    title: "Pharmacy sticker barcode",
    hint: "The sticker the pharmacy or importer added, if any. One photo is enough — no need to repeat a barcode already taken.",
    optional: true,
  },
];

/**
 * Guided capture: the phone camera opens for each step in turn (front, back, expiry, barcode, sticker).
 * Barcodes are decoded on the phone; then one server job decodes again, matches the product and reads
 * the printed text with the local model. onResult(result) gets the server's answer.
 */
export default function PhotoAdd({ onResult, gtin, nameHint }) {
  const input = useRef(null);
  const [avail, setAvail] = useState(null);
  const [step, setStep] = useState(0); // index into STEPS; STEPS.length = review
  const [photos, setPhotos] = useState({}); // key → { preview, codes }
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState(false);
  const pendingKey = useRef(null);

  useEffect(() => {
    api.get("/api/identify/status").then((s) => setAvail(!!s.enabled)).catch(() => setAvail(false));
  }, []);

  const openCamera = (key) => {
    pendingKey.current = key;
    input.current?.click();
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const key = pendingKey.current;
    if (!file || !key) return;
    setWorking(true);
    try {
      const [small, codes, tiny] = await Promise.all([downscale(file, 1280), decodePhoto(file), key === "front" ? downscale(file, 360, 0.8) : null]);
      const preview = await blobToDataUrl(small);
      const thumb = tiny ? await blobToDataUrl(tiny) : null;
      setPhotos((p) => ({ ...p, [key]: { preview, codes, thumb } }));
      const idx = STEPS.findIndex((s) => s.key === key);
      if (idx >= 0 && idx === step) setStep(idx + 1);
      if (codes.length) setStatus({ text: `Barcode read: ${codes[0].replace(/[\u0000-\u001f]/g, "·").slice(0, 32)}` });
      else if (key === "barcode" || key === "sticker") setStatus({ text: "No barcode found in that photo — try closer and sharper, or carry on; the server tries again." });
      else setStatus(null);
    } catch (err) {
      setStatus({ text: err.message, error: true });
    } finally {
      setWorking(false);
    }
  };

  const identify = async () => {
    const list = STEPS.map((s) => photos[s.key]).filter(Boolean);
    if (!list.length) return;
    setBusy(true);
    setStatus({ text: "Uploading…" });
    try {
      const thumb = photos.front?.thumb || null;
      const { id } = await api.post("/api/identify", {
        images: list.map((p) => p.preview),
        codes: list.flatMap((p) => p.codes),
        thumb,
        today: todayKey(),
        gtin: gtin || undefined,
        name: nameHint || undefined,
      });
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const j = await api.get(`/api/identify/${id}`);
        if (j.state === "done") {
          const r = j.result;
          const codes = (r.codes || []).map((c) => `${c.display}${c.fromPrint ? " (read from the printed GTIN)" : ""}`);
          const ignored = (r.ignoredCodes || []).map((c) => `${c.display} ignored — it belongs to another pack that was in the photo`);
          setStatus({ text: [codes.length ? `Barcodes: ${codes.join(" · ")}` : "No barcode found — you can type one in the form.", ...ignored].join(" · ") });
          onResult({ ...r, thumb });
          break;
        }
        if (j.state === "error") {
          setStatus({ text: `Could not read the photos: ${j.error}`, error: true });
          break;
        }
        setStatus({ text: j.detail || "Working…" });
      }
    } catch (err) {
      setStatus({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const count = Object.keys(photos).length;
  const cur = STEPS[step];
  const codesFound = Object.values(photos).flatMap((p) => p.codes).length;

  return (
    <div>
      <input ref={input} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={onFile} />
      {/* progress dots */}
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {STEPS.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setStep(i)}
            title={s.title}
            style={{ flex: 1, height: 6, borderRadius: 3, border: "none", padding: 0, background: photos[s.key] ? C.accent : i === step ? C.borderSoft : C.border }}
          />
        ))}
      </div>

      {cur ? (
        <div style={{ ...S.card, textAlign: "center", padding: "18px 14px" }}>
          <div style={S.eyebrow}>
            Step {step + 1} of {STEPS.length}
            {cur.optional ? " · optional" : ""}
          </div>
          <div style={{ fontWeight: 800, fontSize: 20, margin: "6px 0 4px" }}>{cur.title}</div>
          <div style={{ color: C.muted, fontSize: 13.5, marginBottom: 14 }}>{cur.hint}</div>
          {photos[cur.key] && <img src={photos[cur.key].preview} alt="" style={{ width: "100%", maxHeight: 180, objectFit: "cover", borderRadius: 10, marginBottom: 12 }} />}
          <button style={{ ...S.btnPrimary, width: "100%" }} type="button" onClick={() => openCamera(cur.key)} disabled={working || busy}>
            {working ? "…" : photos[cur.key] ? "📷 Retake" : "📷 Open camera"}
          </button>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            {step > 0 && (
              <button style={{ ...S.btnGhost, flex: 1 }} type="button" onClick={() => setStep(step - 1)}>
                ← Back
              </button>
            )}
            <button style={{ ...S.btnGhost, flex: 1 }} type="button" onClick={() => setStep(step + 1)}>
              {photos[cur.key] ? "Next →" : "Skip →"}
            </button>
            {count > 0 && (
              <button style={{ ...S.btn, flex: 1 }} type="button" onClick={() => setStep(STEPS.length)}>
                Done ({count})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ ...S.card, padding: "14px" }}>
          <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 4 }}>Ready to identify</div>
          <div style={{ color: C.muted, fontSize: 13, marginBottom: 10 }}>
            {count} photo{count === 1 ? "" : "s"}
            {codesFound ? ` · ${codesFound} barcode${codesFound > 1 ? "s" : ""} read` : " · no barcode read yet (the server will try again)"}
            {avail === false ? " · the vision model is off, only barcodes will be used" : ""}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6, marginBottom: 12 }}>
            {STEPS.map((s, i) => (
              <button key={s.key} type="button" onClick={() => setStep(i)} style={{ background: "none", border: `1px solid ${photos[s.key] ? C.accent : C.border}`, borderRadius: 8, padding: 3, color: C.muted }}>
                {photos[s.key] ? <img src={photos[s.key].preview} alt="" style={{ width: "100%", height: 44, objectFit: "cover", borderRadius: 5 }} /> : <div style={{ height: 44, fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>＋</div>}
                <div style={{ fontSize: 9.5, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.title.split(" ")[0]}</div>
              </button>
            ))}
          </div>
          <button style={{ ...S.btnPrimary, width: "100%" }} type="button" onClick={identify} disabled={busy || !count}>
            {busy ? "Working…" : "Identify"}
          </button>
          {busy && <div style={{ color: C.dim, fontSize: 12, marginTop: 8 }}>Borrowing the graphics card from the miner can take up to a minute the first time.</div>}
        </div>
      )}
      {status && <div style={{ color: status.error ? C.red : C.muted, fontSize: 12.5, marginTop: 4 }}>{status.text}</div>}
    </div>
  );
}

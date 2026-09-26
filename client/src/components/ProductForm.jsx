import { useEffect, useRef, useState } from "react";
import { S, C } from "../theme.js";
import { api } from "../api.js";
import UnitForm, { unitFormState, unitFormToBody } from "./UnitForm.jsx";
import PhotoAdd from "./PhotoAdd.jsx";
import Sheet from "./Sheet.jsx";

const blank = (p = {}) => ({
  name: p.name || "",
  brand: p.brand || "",
  generic: p.generic || "",
  person: p.person || "",
  prescription: p.prescription || "",
  strength: p.strength || "",
  form: p.form || "other",
  category: p.category || "other",
  tags: p.tags || [],
  notes: p.notes || "",
  imageUrl: p.imageUrl || null,
});

/**
 * Create or edit a product. For a new product from a scan, `scan` carries { code, gs1, lookup } and the
 * form also creates the first pack + barcode alias in the same request.
 */
const FREQ = ["1 time a day", "2 times a day", "3 times a day", "4 times a day", "every 4 hours", "every 6 hours", "every 8 hours", "every 12 hours", "when needed"];
const WHEN = ["before breakfast", "after breakfast", "before food", "after food", "with food", "at bedtime", "on an empty stomach"];
const FOR = ["for 1 day", "for 2 days", "for 3 days", "for 4 days", "for 5 days", "for 6 days", "for 1 week", "for 10 days", "for 2 weeks", "for 3 weeks", "for 1 month", "for 3 months", "until finished", "ongoing"];

/**
 * Doctor's instructions as tap-to-pick chips (how often · when) plus a free-text box for the rest
 * (dose, duration, anything unusual). Stored as one readable line, e.g. "2 times a day · after food · 1 tablet for 5 days".
 */
function PrescriptionPicker({ value, onChange }) {
  const parts = String(value || "").split(" · ").map((x) => x.trim());
  const freq = parts.find((x) => FREQ.includes(x)) || "";
  const when = parts.find((x) => WHEN.includes(x)) || "";
  const dur = parts.find((x) => FOR.includes(x)) || "";
  const custom = parts.filter((x) => x && !FREQ.includes(x) && !WHEN.includes(x) && !FOR.includes(x)).join(" · ");
  const emit = (nf, nw, nd, nc) => onChange([nf, nw, nd, nc.trim()].filter(Boolean).join(" · "));
  return (
    <div>
      <div style={{ ...S.label, marginTop: 4, marginBottom: 2, textTransform: "none", letterSpacing: 0, color: C.dim }}>How often</div>
      <div className="chips">
        {FREQ.map((x) => (
          <button key={x} type="button" style={S.chip(freq === x)} onClick={() => emit(freq === x ? "" : x, when, dur, custom)}>
            {x}
          </button>
        ))}
      </div>
      <div style={{ ...S.label, marginTop: 6, marginBottom: 2, textTransform: "none", letterSpacing: 0, color: C.dim }}>When</div>
      <div className="chips">
        {WHEN.map((x) => (
          <button key={x} type="button" style={S.chip(when === x)} onClick={() => emit(freq, when === x ? "" : x, dur, custom)}>
            {x}
          </button>
        ))}
      </div>
      <div style={{ ...S.label, marginTop: 6, marginBottom: 2, textTransform: "none", letterSpacing: 0, color: C.dim }}>For how long</div>
      <div className="chips">
        {FOR.map((x) => (
          <button key={x} type="button" style={S.chip(dur === x)} onClick={() => emit(freq, when, dur === x ? "" : x, custom)}>
            {x.replace(/^for /, "")}
          </button>
        ))}
      </div>
      <input
        style={{ ...S.textInput, marginTop: 8 }}
        value={custom}
        onChange={(e) => emit(freq, when, dur, e.target.value)}
        placeholder="Dose or anything else, e.g. 1 tablet · 5 ml · half a tablet"
      />
      {value && <div style={{ color: C.accentText, fontSize: 12.5, marginTop: 6 }}>Saved as: {value}</div>}
    </div>
  );
}

/** Under a field: what the packaging said, or a warning that the model guessed. */
function Ev({ ev, field }) {
  if (!ev) return null;
  const quote = ev.evidence?.[field];
  const guessed = ev.guessed?.includes(field);
  if (!quote && !guessed) return null;
  return (
    <div style={{ fontSize: 11.5, marginTop: 3, color: guessed && !quote ? C.amber : C.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={quote || ""}>
      {quote ? `on the box: “${quote}”` : "not on the box — guessed, please check"}
    </div>
  );
}

export default function ProductForm({ catalog, product, scan, onSaved, onCancel, onExisting }) {
  const editing = !!product;
  const v = scan?.vision;
  const [f, setF] = useState(() =>
    blank(
      product || {
        name: v?.name || scan?.lookup?.name || "",
        brand: v?.brand || scan?.lookup?.brand || "",
        generic: v?.generic || "",
        strength: v?.strength || scan?.lookup?.quantity || "",
        form: v?.form,
        category: v?.category,
        tags: v?.tags,
        notes: v?.notes,
        imageUrl: scan?.lookup?.imageUrl || null,
      }
    )
  );
  const [unit, setUnit] = useState(() => unitFormState({ ...(scan?.unit || scan?.gs1 || {}), count: 1 }));
  /** Merge a photo-identification result into the form without overwriting what the user typed. */
  const applyVision = (r) => {
    const vv = r.vision;
    if (vv)
      setF((cur) => ({
        ...cur,
        name: cur.name || vv.name,
        brand: cur.brand || vv.brand,
        generic: cur.generic || vv.generic,
        strength: cur.strength || vv.strength,
        form: cur.form !== "other" ? cur.form : vv.form,
        category: cur.category !== "other" ? cur.category : vv.category,
        tags: [...new Set([...cur.tags, ...vv.tags])],
        notes: cur.notes || vv.notes,
      }));
    if (vv) setEvidence(vv);
    if (r.thumb) setThumb(r.thumb);
    if (r.unit?.expiry && !editing) setUnit((cur) => (cur.year && cur.month ? cur : unitFormState({ ...r.unit, count: cur.count || 1 })));
    for (const c of r.codes || (r.code ? [r.code] : [])) if (!codesRef.current.some((x) => x.key14 === c.key14)) codesRef.current.push(c);
    setWizard(false);
  };
  const codesRef = useRef(scan?.codes?.length ? scan.codes : scan?.code ? [scan.code] : []);
  const [wizard, setWizard] = useState(false);
  const people = catalog?.people || [];
  // "Other…" in the dropdown reveals a text box; a name not in the list keeps the box open
  const [otherPerson, setOtherPerson] = useState(() => !!(product?.person && !people.includes(product.person)));
  const [thumb, setThumb] = useState(scan?.thumb || null); // front-of-box picture → product icon
  const [similar, setSimilar] = useState([]); // possible duplicates of what is being typed
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (editing || !f.name.trim()) return setSimilar([]);
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ name: f.name, generic: f.generic, strength: f.strength });
      api.get(`/api/products/similar?${qs}`).then(setSimilar).catch(() => setSimilar([]));
    }, 400);
    return () => clearTimeout(t);
  }, [f.name, f.generic, f.strength, editing]);

  /** The user says it is the same medicine: link the new barcodes to it and add the pack there. */
  const useExisting = async (p) => {
    setBusy(true);
    try {
      for (const c of codesRef.current) {
        try {
          await api.post(`/api/products/${p.id}/barcodes`, { display: c.display, kind: c.kind });
        } catch {
          /* already linked or owned elsewhere */
        }
      }
      if (thumb && !p.imageUrl) await api.patch(`/api/products/${p.id}`, { imageData: thumb });
      onExisting?.(p, unitFormToBody(unit));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const [evidence, setEvidence] = useState(scan?.vision || null); // { evidence: {field: quote}, guessed: [field], checks: [] }
  const [tagInput, setTagInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [lookingUp, setLookingUp] = useState(false);

  const set = (k, v) => setF({ ...f, [k]: v });
  const toggleTag = (t) => {
    const v = t.trim().toLowerCase();
    if (!v) return;
    set("tags", f.tags.includes(v) ? f.tags.filter((x) => x !== v) : [...f.tags, v]);
  };
  const addTagInput = () => {
    tagInput
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .forEach((t) => !f.tags.includes(t) && (f.tags = [...f.tags, t]));
    setF({ ...f, tags: f.tags });
    setTagInput("");
  };

  const save = async () => {
    if (!f.name.trim()) return setError("Give it a name.");
    setBusy(true);
    setError(null);
    try {
      let out;
      if (editing) out = await api.patch(`/api/products/${product.id}`, { ...f, source: product.source });
      else
        out = await api.post("/api/products", {
          ...f,
          source: scan?.lookup?.source || "manual",
          barcodes: codesRef.current.map((c) => ({ display: c.display, kind: c.kind })),
          imageData: thumb || undefined,
          unit: unitFormToBody(unit),
        });
      onSaved(out);
    } catch (e) {
      if (e.status === 409 && e.data?.product) {
        // someone added this medicine in the meantime: offer to add the pack to theirs
        setSimilar([e.data.product]);
        setDismissed(false);
        setError("This barcode already belongs to a medicine that was just added — add your pack to it below.");
      } else setError(e.message);
      setBusy(false);
    }
  };

  const lookupAgain = async () => {
    if (!scan?.code?.key14) return;
    setLookingUp(true);
    try {
      const r = await api.get(`/api/lookup/${encodeURIComponent(scan.code.display)}?force=1`);
      if (r.lookup) setF({ ...f, name: f.name || r.lookup.name, brand: f.brand || r.lookup.brand, strength: f.strength || r.lookup.quantity, imageUrl: r.lookup.imageUrl || f.imageUrl });
      else setError("Not found online — please type the name.");
    } catch (e) {
      setError(e.message);
    } finally {
      setLookingUp(false);
    }
  };

  const suggested = (catalog?.suggestedTags || []).filter((t) => !f.tags.includes(t));

  return (
    <div>
      {codesRef.current.length > 0 && (
        <div style={{ ...S.card, padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={S.label}>Barcode{codesRef.current.length > 1 ? "s" : ""}</div>
            <div style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 14, wordBreak: "break-all" }}>
              {codesRef.current.map((c) => (
                <span key={c.key14 || c.display} style={{ marginRight: 10 }}>
                  {c.display}
                  {c.fromPrint && <span style={{ color: C.muted, fontSize: 11, fontFamily: "inherit" }}> printed GTIN</span>}
                </span>
              ))}
            </div>
            {scan?.lookup && <div style={{ color: C.accentText, fontSize: 12, marginTop: 2 }}>Pre-filled from {scan.lookup.source}. Check it.</div>}
            {scan?.vision && <div style={{ color: C.accentText, fontSize: 12, marginTop: 2 }}>Pre-filled from the photos{scan.vision.confidence < 0.5 ? " — not very sure, please check" : ", please check"}.</div>}
          </div>
          {scan?.code && (
            <button style={S.btnGhost} onClick={lookupAgain} disabled={lookingUp} type="button">
              {lookingUp ? "…" : "Look up online"}
            </button>
          )}
        </div>
      )}
      {!editing && !scan?.vision && (
        <button style={{ ...S.btn, width: "100%", marginBottom: 12 }} type="button" onClick={() => setWizard(true)}>
          📷 Fill in from photos of the box
        </button>
      )}
      {wizard && (
        <Sheet title="Photos of the box" onClose={() => setWizard(false)}>
          <PhotoAdd gtin={codesRef.current[0]?.display} nameHint={f.name} onResult={applyVision} />
        </Sheet>
      )}
      {!editing && !dismissed && similar.length > 0 && (
        <div style={{ ...S.card, borderColor: C.amber, background: C.amberBg }}>
          <div style={{ fontWeight: 700, fontSize: 14.5 }}>Looks like you already have this</div>
          {similar.map((p) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
                <div style={{ color: C.muted, fontSize: 12.5 }}>
                  {[p.generic, p.strength].filter(Boolean).join(" · ")} · {p.qty} {p.qty === 1 ? "pack" : "packs"} in stock
                </div>
              </div>
              <button style={S.btnPrimary} onClick={() => useExisting(p)} disabled={busy} type="button">
                Add pack to it
              </button>
            </div>
          ))}
          <button style={{ ...S.btnGhost, marginTop: 10 }} onClick={() => setDismissed(true)} type="button">
            No, this is a different medicine
          </button>
        </div>
      )}
      {evidence?.checks?.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          {evidence.checks.map((c) => (
            <div key={c.key} style={{ fontSize: 12.5, color: c.ok ? C.green : C.amber }}>
              {c.ok ? "✓" : "!"} {c.text}
            </div>
          ))}
        </div>
      )}
      {thumb && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <img src={thumb} alt="" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 12, border: `1px solid ${C.border}` }} />
          <div style={{ color: C.muted, fontSize: 12.5 }}>The front photo becomes this medicine's picture in the list.</div>
        </div>
      )}
      <label style={S.label}>Name (as on the box)</label>
      <input style={S.textInput} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Panadol Extra" autoFocus={!f.name} />
      <Ev ev={evidence} field="name" />
      <label style={{ ...S.label, marginTop: 10 }}>What it is (active ingredient / generic)</label>
      <input style={S.textInput} value={f.generic} onChange={(e) => set("generic", e.target.value)} placeholder="e.g. Paracetamol · Isotonic sea water" />
      <Ev ev={evidence} field="generic" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
        <div>
          <label style={S.label}>Strength / size</label>
          <input style={S.textInput} value={f.strength} onChange={(e) => set("strength", e.target.value)} placeholder="500 mg · 10 ml" />
          <Ev ev={evidence} field="strength" />
        </div>
        <div>
          <label style={S.label}>Brand</label>
          <input style={S.textInput} value={f.brand} onChange={(e) => set("brand", e.target.value)} placeholder="optional" />
          <Ev ev={evidence} field="brand" />
        </div>
        <div>
          <label style={S.label}>Form</label>
          <select style={S.select} value={f.form} onChange={(e) => set("form", e.target.value)}>
            {(catalog?.forms || []).map((o) => (
              <option key={o.key} value={o.key}>
                {o.emoji} {o.label}
              </option>
            ))}
          </select>
          <Ev ev={evidence} field="form" />
        </div>
        <div>
          <label style={S.label}>Category</label>
          <select style={S.select} value={f.category} onChange={(e) => set("category", e.target.value)}>
            {(catalog?.categories || []).map((o) => (
              <option key={o.key} value={o.key}>
                {o.emoji} {o.label}
              </option>
            ))}
          </select>
          <Ev ev={evidence} field="category" />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
        <div>
          <label style={S.label}>For whom (optional)</label>
          <select
            style={S.select}
            value={otherPerson ? "__other" : f.person}
            onChange={(e) => {
              if (e.target.value === "__other") { setOtherPerson(true); set("person", ""); }
              else { setOtherPerson(false); set("person", e.target.value); }
            }}
          >
            <option value="">Nobody in particular</option>
            {people.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
            <option value="__other">Other…</option>
          </select>
          {otherPerson && <input style={{ ...S.textInput, marginTop: 6 }} value={f.person} onChange={(e) => set("person", e.target.value)} placeholder="Name" autoFocus />}
        </div>
      </div>

      <label style={{ ...S.label, marginTop: 12 }}>Prescribed by a doctor? (optional)</label>
      <PrescriptionPicker value={f.prescription} onChange={(v) => set("prescription", v)} />

      <label style={{ ...S.label, marginTop: 12 }}>What is it for (tags)</label>
      <div style={{ marginBottom: 6 }}>
        {f.tags.map((t) => (
          <button key={t} style={{ ...S.tag, border: "none", cursor: "pointer" }} onClick={() => toggleTag(t)} type="button" title="remove">
            {t} ✕
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          style={S.textInput}
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTagInput())}
          placeholder="headache, fever, kids…"
        />
        <button style={S.btn} onClick={addTagInput} type="button">
          Add
        </button>
      </div>
      {suggested.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          {suggested.map((t) => (
            <button key={t} style={S.chip(false)} onClick={() => toggleTag(t)} type="button">
              + {t}
            </button>
          ))}
        </div>
      )}

      <label style={{ ...S.label, marginTop: 12 }}>Notes</label>
      <textarea style={{ ...S.textInput, minHeight: 60, resize: "vertical" }} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Dose, who takes it, where it is kept…" />

      {!editing && (
        <div style={{ ...S.card, marginTop: 14 }}>
          <div style={{ ...S.eyebrow, marginBottom: 8 }}>
            First pack{scan?.unit?.source === "gs1" || scan?.gs1?.expiry ? " · expiry read from the DataMatrix" : scan?.unit?.source === "vision" ? " · expiry read from the printed text" : ""}
          </div>
          <UnitForm value={unit} onChange={setUnit} showCount />
          <Ev ev={evidence} field="expiry" />
          <Ev ev={evidence} field="lot" />
        </div>
      )}

      {error && <div style={{ color: C.red, fontSize: 13, marginTop: 10 }}>{error}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button style={{ ...S.btn, flex: 1 }} onClick={onCancel} type="button">
          Cancel
        </button>
        <button style={{ ...S.btnPrimary, flex: 2 }} onClick={save} disabled={busy} type="button">
          {busy ? "Saving…" : editing ? "Save" : "Add to stock"}
        </button>
      </div>
    </div>
  );
}

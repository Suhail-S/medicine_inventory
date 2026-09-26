import { useCallback, useEffect, useRef, useState } from "react";
import { S, C, fmtExpiry, fmtDays, statusColor } from "../theme.js";
import { api } from "../api.js";
import Sheet from "./Sheet.jsx";
import ProductIcon from "./ProductIcon.jsx";
import ProductForm from "./ProductForm.jsx";
import UnitForm, { unitFormState, unitFormToBody } from "./UnitForm.jsx";
import { decodePhoto, downscale, blobToDataUrl } from "../scanner.js";

/** Reasons offered when taking a non-expired pack out of stock. */
const OUT_REASONS = ["used", "finished", "lost", "other"];

export default function ProductSheet({ id, catalog, today, mode, prefill, onClose, onChanged, toast }) {
  const aliasInput = useRef(null);
  const [p, setP] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState(mode === "addPack" ? "addPack" : "detail"); // detail | edit | addPack | editUnit
  const [unit, setUnit] = useState(() => unitFormState({ ...(prefill || {}), count: 1 }));
  const [editingUnit, setEditingUnit] = useState(null);
  const [askReason, setAskReason] = useState(null); // unit id awaiting a reason
  const [alias, setAlias] = useState("");
  const [busy, setBusy] = useState(false);
  const [askSame, setAskSame] = useState(false); // "+1": same expiry as the last pack?
  const [askWhich, setAskWhich] = useState(false); // "−1": which pack, when they differ

  const load = useCallback(async () => {
    try {
      setP(await api.get(`/api/products/${id}?today=${today}`));
    } catch (e) {
      setError(e.message);
    }
  }, [id, today]);
  useEffect(() => {
    load();
  }, [load]);

  const changed = (detail) => {
    if (detail) setP(detail);
    onChanged?.();
  };

  const remove = async (u, reason) => {
    setAskReason(null);
    setBusy(true);
    try {
      const r = await api.post(`/api/units/${u.id}/remove`, { reason, today });
      changed(r.product);
      const label = catalog?.reasons?.find((x) => x.key === reason)?.label || reason;
      toast?.(`${label}: ${p.name}`, {
        label: "Undo",
        run: async () => {
          const rr = await api.post(`/api/units/${u.id}/restore`, { today });
          changed(rr.product);
        },
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  /** Most recently added pack still in stock: the template for "+1". */
  const lastPack = p?.units?.length ? p.units.reduce((a, b) => (b.id > a.id ? b : a)) : null;

  /** −1: one tap when all packs are alike; otherwise ask which pack was used. */
  const packsAlike = (units) => units.every((u) => u.expiry === units[0].expiry && (u.lot || "") === (units[0].lot || ""));
  const quickMinus = async () => {
    if (!p.units.length) return;
    setAskSame(false);
    if (p.units.length === 1 || packsAlike(p.units)) {
      await remove(p.units[0], "used"); // units arrive sorted by expiry, soonest first
    } else {
      setAskWhich(true);
    }
  };

  /** +1 with the same expiry/lot as the last pack. */
  const quickPlus = async () => {
    setAskSame(false);
    setBusy(true);
    try {
      const r = await api.post(`/api/products/${id}/units`, { expiry: lastPack.expiry, expiryPrecision: lastPack.expiryPrecision, lot: lastPack.lot, count: 1, today });
      changed(r.product);
      toast?.(`Added 1 pack of ${p.name} (${lastPack.expiry ? fmtExpiry(lastPack.expiry, lastPack.expiryPrecision) : "no expiry"})`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const addPack = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/api/products/${id}/units`, { ...unitFormToBody(unit), today });
      changed(r.product);
      setView("detail");
      setUnit(unitFormState({ count: 1 }));
      toast?.(`Added ${r.ids.length} pack${r.ids.length > 1 ? "s" : ""} of ${p.name}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveUnit = async () => {
    setBusy(true);
    try {
      const r = await api.patch(`/api/units/${editingUnit.id}`, { ...unitFormToBody(unit), today });
      changed(r.product);
      setView("detail");
      setEditingUnit(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const addAlias = async () => {
    if (!alias.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/products/${id}/barcodes`, { display: alias.trim() });
      setAlias("");
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  /** Photo of a barcode → decode on the phone, then on the server → link it here. */
  const aliasFromPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      let codes = await decodePhoto(file);
      if (!codes.length) {
        const small = await blobToDataUrl(await downscale(file, 1600));
        const { id: jobId } = await api.post("/api/identify", { images: [small], decodeOnly: true, today });
        for (;;) {
          await new Promise((r) => setTimeout(r, 1000));
          const j = await api.get(`/api/identify/${jobId}`);
          if (j.state === "done") {
            codes = j.result.decoded;
            break;
          }
          if (j.state === "error") throw new Error(j.error);
        }
      }
      if (!codes.length) throw new Error("No barcode found in that photo — try closer and sharper.");
      for (const c of codes) await api.post(`/api/products/${id}/barcodes`, { display: c });
      await load();
      onChanged?.();
      toast?.(`Barcode linked to ${p.name}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const removeAlias = async (code14) => {
    try {
      await api.del(`/api/products/${id}/barcodes/${encodeURIComponent(code14)}`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const deleteProduct = async () => {
    if (!window.confirm(`Delete "${p.name}" and its ${p.units.length} pack(s)?`)) return;
    try {
      await api.del(`/api/products/${id}?force=1`);
      onChanged?.();
      onClose();
    } catch (e) {
      setError(e.message);
    }
  };

  if (!p) {
    return (
      <Sheet title="…" onClose={onClose}>
        <div style={{ color: error ? C.red : C.muted, padding: 20, textAlign: "center" }}>{error || "Loading…"}</div>
      </Sheet>
    );
  }

  if (view === "edit") {
    return (
      <Sheet title="Edit medicine" onClose={onClose}>
        <ProductForm
          catalog={catalog}
          product={p}
          onCancel={() => setView("detail")}
          onSaved={(d) => {
            changed(d);
            setView("detail");
          }}
        />
      </Sheet>
    );
  }

  if (view === "addPack" || view === "editUnit") {
    const isEdit = view === "editUnit";
    return (
      <Sheet
        title={isEdit ? "Edit pack" : `Add pack · ${p.name}`}
        onClose={onClose}
        footer={
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...S.btn, flex: 1 }} onClick={() => setView("detail")} type="button">
              Back
            </button>
            <button style={{ ...S.btnPrimary, flex: 2 }} onClick={isEdit ? saveUnit : addPack} disabled={busy} type="button">
              {busy ? "Saving…" : isEdit ? "Save" : `Add ${unit.count > 1 ? unit.count + " packs" : "1 pack"}`}
            </button>
          </div>
        }
      >
        {!isEdit && prefill?.expiry && <div style={{ color: C.accentText, fontSize: 13, marginBottom: 10 }}>Expiry and lot were read from the pack's barcode.</div>}
        <UnitForm value={unit} onChange={setUnit} showCount={!isEdit} />
        {error && <div style={{ color: C.red, fontSize: 13, marginTop: 10 }}>{error}</div>}
      </Sheet>
    );
  }

  const cat = catalog?.categories?.find((c) => c.key === p.category);
  const form = catalog?.forms?.find((f) => f.key === p.form);
  return (
    <Sheet
      title={
        <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
          <ProductIcon product={p} catalog={catalog} size={40} />
          <div style={{ minWidth: 0 }}>
            <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
            <div style={{ color: C.muted, fontSize: 12, fontWeight: 500 }}>{[p.strength, p.brand].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      }
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8 }}>
          <button style={S.btn} onClick={() => setView("edit")} type="button">
            Edit
          </button>
          <button style={{ ...S.btnPrimary, flex: 1 }} onClick={onClose} type="button">
            Done
          </button>
        </div>
      }
    >
      {p.generic && <div style={{ fontSize: 14, marginBottom: 4 }}>{p.generic}</div>}
      {(p.person || p.prescription) && (
        <div style={{ ...S.card, padding: "10px 12px", marginBottom: 8 }}>
          {p.person && (
            <div style={{ fontSize: 13.5 }}>
              <span style={{ color: C.muted }}>For </span>
              <b>{p.person}</b>
            </div>
          )}
          {p.prescription && (
            <div style={{ fontSize: 13.5, marginTop: p.person ? 4 : 0 }}>
              <span style={{ color: C.muted }}>Prescribed: </span>
              {p.prescription}
            </div>
          )}
        </div>
      )}
      <div style={{ color: C.muted, fontSize: 13, marginBottom: 6 }}>
        {cat?.emoji} {cat?.label} · {form?.label}
      </div>
      {p.tags.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          {p.tags.map((t) => (
            <span key={t} style={S.tag}>
              {t}
            </span>
          ))}
        </div>
      )}
      {p.notes && <div style={{ fontSize: 13.5, whiteSpace: "pre-wrap", marginBottom: 8 }}>{p.notes}</div>}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, marginBottom: 8 }}>
        <h2 style={{ ...S.h2, margin: 0 }}>In stock</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button style={{ ...S.btn, width: 44, padding: "8px 0", fontSize: 18 }} onClick={quickMinus} disabled={busy || p.units.length === 0} type="button" title="One pack used up">
            −
          </button>
          <div style={{ fontWeight: 800, fontSize: 22, minWidth: 28, textAlign: "center" }}>{p.units.length}</div>
          <button
            style={{ ...S.btn, width: 44, padding: "8px 0", fontSize: 18 }}
            onClick={() => {
              setAskWhich(false);
              lastPack ? setAskSame(true) : setView("addPack");
            }}
            disabled={busy}
            type="button"
            title="Add one pack"
          >
            +
          </button>
        </div>
      </div>
      {askWhich && (
        <div style={{ ...S.card, borderColor: C.accentBorder, background: C.accentBg }}>
          <div style={{ fontWeight: 700, fontSize: 14.5 }}>Which pack did you use up?</div>
          <div style={{ color: C.muted, fontSize: 13, margin: "2px 0 8px" }}>The packs in stock have different dates. Look at the pack you are throwing away.</div>
          {p.units.map((u, i) => (
            <button
              key={u.id}
              style={{ ...S.btn, width: "100%", textAlign: "left", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center", borderColor: i === 0 ? C.accent : C.border }}
              onClick={() => {
                setAskWhich(false);
                remove(u, "used");
              }}
              disabled={busy}
              type="button"
            >
              <span>
                {u.expiry ? fmtExpiry(u.expiry, u.expiryPrecision) : "No expiry"}
                {u.lot ? <span style={{ color: C.muted, fontWeight: 500 }}> · lot {u.lot}</span> : null}
              </span>
              <span style={S.pill(u.status)}>{i === 0 ? "soonest" : u.expiry ? fmtDays(u.expiry) : ""}</span>
            </button>
          ))}
          <button style={S.btnGhost} onClick={() => setAskWhich(false)} type="button">
            Cancel
          </button>
        </div>
      )}
      {askSame && lastPack && (
        <div style={{ ...S.card, borderColor: C.accentBorder, background: C.accentBg }}>
          <div style={{ fontWeight: 700, fontSize: 14.5 }}>Same expiry as the last pack?</div>
          <div style={{ color: C.muted, fontSize: 13, margin: "2px 0 10px" }}>
            Last pack: {lastPack.expiry ? fmtExpiry(lastPack.expiry, lastPack.expiryPrecision) : "no expiry"}
            {lastPack.lot ? ` · lot ${lastPack.lot}` : ""}. Check the new pack before you answer.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...S.btnPrimary, flex: 1 }} onClick={quickPlus} disabled={busy} type="button">
              Yes, same
            </button>
            <button
              style={{ ...S.btn, flex: 1 }}
              onClick={() => {
                setAskSame(false);
                setUnit(unitFormState({ count: 1 }));
                setView("addPack");
              }}
              type="button"
            >
              No, different date
            </button>
            <button style={S.btnGhost} onClick={() => setAskSame(false)} type="button">
              Cancel
            </button>
          </div>
        </div>
      )}
      {p.units.length === 0 && <div style={{ color: C.muted, fontSize: 13.5 }}>Nothing in stock. Tap + when you buy one.</div>}
      {p.units.map((u) => {
        const col = statusColor(u.status);
        const expired = u.status === "expired";
        return (
          <div key={u.id} style={{ ...S.row, flexWrap: "wrap" }}>
            <button
              onClick={() => {
                setEditingUnit(u);
                setUnit(unitFormState(u));
                setView("editUnit");
              }}
              style={{ background: "none", border: "none", color: C.text, textAlign: "left", padding: 0, flex: 1, minWidth: 140 }}
              type="button"
            >
              <div style={{ fontWeight: 700, fontSize: 14.5, color: expired ? C.red : C.text }}>
                {u.expiry ? fmtExpiry(u.expiry, u.expiryPrecision) : "No expiry set"}
                <span style={{ ...S.pill(u.status), marginLeft: 8 }}>{expired ? "EXPIRED" : u.expiry ? fmtDays(u.expiry) : col.label}</span>
              </div>
              <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>
                {[u.lot && `Lot ${u.lot}`, u.note].filter(Boolean).join(" · ") || "tap to edit"}
              </div>
            </button>
            {expired ? (
              <button style={S.btnDanger} onClick={() => remove(u, "expired")} disabled={busy} type="button">
                Throw out
              </button>
            ) : askReason === u.id ? (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
                {OUT_REASONS.map((r) => (
                  <button key={r} style={S.chip(false)} onClick={() => remove(u, r)} type="button">
                    {catalog?.reasons?.find((x) => x.key === r)?.label || r}
                  </button>
                ))}
                <button style={S.chip(false)} onClick={() => setAskReason(null)} type="button">
                  Cancel
                </button>
              </div>
            ) : (
              <button style={S.btn} onClick={() => setAskReason(u.id)} disabled={busy} type="button">
                Take out
              </button>
            )}
          </div>
        );
      })}

      <h2 style={S.h2}>Barcodes</h2>
      {p.aliases.map((b) => (
        <div key={b.code14} style={S.row}>
          <span style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13.5, wordBreak: "break-all" }}>
            {b.display} <span style={{ color: C.dim, fontSize: 11 }}>{b.kind}</span>
          </span>
          <button style={S.iconBtn} onClick={() => removeAlias(b.code14)} aria-label="Remove barcode" type="button">
            ✕
          </button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input
          style={S.monoInput}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addAlias()}
          placeholder="Type another barcode…"
          inputMode="text"
        />
        <button style={S.btn} onClick={addAlias} disabled={busy || !alias.trim()} type="button">
          Add
        </button>
        <input ref={aliasInput} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={aliasFromPhoto} />
        <button style={S.btn} onClick={() => aliasInput.current?.click()} disabled={busy} type="button" title="Photograph another barcode">
          📷
        </button>
      </div>
      <div style={{ color: C.dim, fontSize: 12, marginTop: 6 }}>The pharmacy sticker and the manufacturer's code can both point here.</div>

      {p.removed.length > 0 && (
        <>
          <h2 style={S.h2}>History</h2>
          {p.removed.map((u) => (
            <div key={u.id} style={{ ...S.row, color: C.muted, fontSize: 13 }}>
              <span>
                {catalog?.reasons?.find((x) => x.key === u.removedReason)?.label || u.removedReason} · {u.expiry ? fmtExpiry(u.expiry, u.expiryPrecision) : "no expiry"}
              </span>
              <span style={{ fontSize: 12 }}>{(u.removedAt || "").slice(0, 10)}</span>
            </div>
          ))}
        </>
      )}
      {error && <div style={{ color: C.red, fontSize: 13, marginTop: 10 }}>{error}</div>}
      <button style={{ ...S.btnGhost, marginTop: 18, color: C.red, borderColor: C.red }} onClick={deleteProduct} type="button">
        Delete this medicine
      </button>
    </Sheet>
  );
}

import { S, C, fmtExpiry, fmtDays } from "../theme.js";
import ProductIcon from "./ProductIcon.jsx";

function UnitRow({ u, expired, onRemove, onOpen, catalog }) {
  const product = { imageUrl: u.productImageUrl, form: u.productForm, category: u.productCategory, status: expired ? "expired" : "soon" };
  return (
    <div style={S.row}>
      <button onClick={() => onOpen(u.productId)} style={{ background: "none", border: "none", color: C.text, textAlign: "left", padding: 0, flex: 1, minWidth: 0, display: "flex", gap: 10, alignItems: "center" }} type="button">
        <ProductIcon product={product} catalog={catalog} size={52} />
        <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {u.productName} <span style={{ color: C.muted, fontWeight: 500 }}>{u.productStrength}</span>
          {u.productPerson && <span style={{ ...S.tag, marginLeft: 6, marginBottom: 0 }}>for {u.productPerson}</span>}
        </div>
        <div style={{ fontSize: 12.5, color: expired ? C.red : C.amber, fontWeight: 600 }}>
          {fmtExpiry(u.expiry, u.expiryPrecision)} · {fmtDays(u.expiry)}
          {u.lot && <span style={{ color: C.dim, fontWeight: 400 }}> · lot {u.lot}</span>}
        </div>
        </div>
      </button>
      {expired ? (
        <button style={S.btnDanger} onClick={() => onRemove(u, "expired")} type="button">
          Throw out
        </button>
      ) : (
        <button style={S.btn} onClick={() => onRemove(u, "used")} type="button">
          Used up
        </button>
      )}
    </div>
  );
}

export default function Expiring({ data, soonDays, onRemove, onOpen, catalog }) {
  const { expired = [], soon = [], counts = {} } = data || {};
  return (
    <div>
      <div style={S.eyebrow}>Expiry check</div>
      <h1 style={S.h1}>Expiry</h1>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, margin: "12px 0 6px" }}>
        <div style={{ ...S.tile, borderColor: counts.expired ? C.red : C.border }}>
          <div style={{ ...S.tileNum, color: counts.expired ? C.red : C.text }}>{counts.expired ?? 0}</div>
          <div style={{ color: C.muted, fontSize: 12 }}>expired</div>
        </div>
        <div style={{ ...S.tile, borderColor: counts.soon ? C.amber : C.border }}>
          <div style={{ ...S.tileNum, color: counts.soon ? C.amber : C.text }}>{counts.soon ?? 0}</div>
          <div style={{ color: C.muted, fontSize: 12 }}>within {soonDays} days</div>
        </div>
        <div style={S.tile}>
          <div style={S.tileNum}>{counts.units ?? 0}</div>
          <div style={{ color: C.muted, fontSize: 12 }}>packs in stock</div>
        </div>
      </div>

      <h2 style={S.h2}>Expired — throw these out</h2>
      {expired.length === 0 ? (
        <div style={{ color: C.muted, fontSize: 13.5 }}>Nothing expired. 🎉</div>
      ) : (
        <div style={{ ...S.card, padding: "0 12px", borderColor: C.red }}>
          {expired.map((u) => (
            <UnitRow key={u.id} u={u} expired onRemove={onRemove} onOpen={onOpen} catalog={catalog} />
          ))}
        </div>
      )}
      <div style={{ color: C.dim, fontSize: 12, marginTop: -4, marginBottom: 8 }}>Expired packs stay listed until you tap “Throw out”, so the bin and the app agree.</div>

      <h2 style={S.h2}>Expiring within {soonDays} days</h2>
      {soon.length === 0 ? (
        <div style={{ color: C.muted, fontSize: 13.5 }}>Nothing expiring soon.</div>
      ) : (
        <div style={{ ...S.card, padding: "0 12px" }}>
          {soon.map((u) => (
            <UnitRow key={u.id} u={u} onRemove={onRemove} onOpen={onOpen} catalog={catalog} />
          ))}
        </div>
      )}
    </div>
  );
}

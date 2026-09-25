import { S, C } from "../theme.js";
import SearchBar from "./SearchBar.jsx";
import ProductCard from "./ProductCard.jsx";

export default function Inventory({ products, loading, catalog, filters, setFilters, counts, onOpen, onAdd }) {
  const { q, category, status } = filters;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 12 }}>
        <div>
          <div style={S.eyebrow}>Home medicine cabinet</div>
          <h1 style={S.h1}>Stock</h1>
          <div style={{ color: C.muted, fontSize: 13 }}>
            {counts.products} {counts.products === 1 ? "medicine" : "medicines"} · {counts.units} {counts.units === 1 ? "pack" : "packs"}
            {counts.expired > 0 && <span style={{ color: C.red, fontWeight: 700 }}> · {counts.expired} expired</span>}
            {counts.soon > 0 && <span style={{ color: C.amber, fontWeight: 700 }}> · {counts.soon} expiring soon</span>}
          </div>
        </div>
        <button style={S.btnPrimary} onClick={onAdd}>
          ＋ Add
        </button>
      </div>
      <SearchBar
        q={q}
        setQ={(v) => setFilters({ ...filters, q: v })}
        category={category}
        setCategory={(v) => setFilters({ ...filters, category: v })}
        status={status}
        setStatus={(v) => setFilters({ ...filters, status: v })}
        catalog={catalog}
      />
      {products.length === 0 ? (
        <div style={{ ...S.card, textAlign: "center", color: C.muted, padding: "34px 14px" }}>
          {loading ? "Loading…" : q || category || status ? "Nothing matches." : "No medicines yet. Tap Add and scan a pack with the camera."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {products.map((p) => (
            <ProductCard key={p.id} product={p} catalog={catalog} onOpen={onOpen} />
          ))}
        </div>
      )}
      <div style={{ color: C.dim, fontSize: 11, textAlign: "center", marginTop: 24 }}>Home Meds · build {__APP_VERSION__}</div>
    </div>
  );
}

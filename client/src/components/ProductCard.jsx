import { S, C, fmtExpiry, statusColor } from "../theme.js";
import ProductIcon from "./ProductIcon.jsx";

/** One row of the stock list: photo | name, what it is, strength | packs, expiry. */
export default function ProductCard({ product, catalog, onOpen }) {
  const col = statusColor(product.status);
  const outOfStock = product.qty === 0;
  const subtitle = [product.generic, product.strength].filter(Boolean).join(" · ") || product.brand || "";
  return (
    <button
      onClick={() => onOpen(product)}
      style={{
        ...S.tile,
        textAlign: "left",
        color: C.text,
        display: "grid",
        gridTemplateColumns: "76px minmax(0, 1fr) auto",
        alignItems: "center",
        gap: 12,
        padding: 10,
        width: "100%",
        opacity: outOfStock ? 0.55 : 1,
        borderColor: product.status === "expired" ? C.red : C.border,
      }}
    >
      <ProductIcon product={product} catalog={catalog} size={76} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.25, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
          {product.name}
        </div>
        {subtitle && (
          <div style={{ color: C.muted, fontSize: 12.5, marginTop: 3, lineHeight: 1.2, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
            {subtitle}
          </div>
        )}
        {product.person && (
          <div style={{ marginTop: 4 }}>
            <span style={{ ...S.tag, marginBottom: 0 }}>for {product.person}</span>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, whiteSpace: "nowrap" }}>
        <span style={{ fontWeight: 800, fontSize: 15, color: outOfStock ? C.dim : C.text }}>
          {product.qty} <span style={{ fontWeight: 600, fontSize: 12, color: C.muted }}>{product.qty === 1 ? "pack" : "packs"}</span>
        </span>
        {outOfStock ? (
          <span style={S.pill("none")}>out</span>
        ) : (
          <span style={S.pill(product.status)} title={col.label}>
            {product.status === "expired"
              ? `${product.expiredCount > 1 ? product.expiredCount + " " : ""}expired`
              : product.nearestExpiry
                ? fmtExpiry(product.nearestExpiry, "month")
                : "no expiry"}
          </span>
        )}
      </div>
    </button>
  );
}

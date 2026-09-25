import { C, statusColor } from "../theme.js";

/** Small square icon: emoji of the dosage form (fallback: category), tinted by expiry status. */
export default function ProductIcon({ product, catalog, size = 46, status }) {
  const form = catalog?.forms?.find((f) => f.key === product.form);
  const cat = catalog?.categories?.find((c) => c.key === product.category);
  const emoji = (product.form !== "other" && form?.emoji) || cat?.emoji || "💊";
  const col = statusColor(status || product.status);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        background: col.bg === "transparent" ? C.bg : col.bg,
        border: `1px solid ${col.bg === "transparent" ? C.border : col.fg}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.5,
        flexShrink: 0,
        overflow: "hidden",
      }}
    >
      {product.imageUrl ? (
        <img src={product.imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => (e.currentTarget.style.display = "none")} />
      ) : (
        emoji
      )}
    </div>
  );
}

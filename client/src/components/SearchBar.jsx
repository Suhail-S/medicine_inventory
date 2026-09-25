import { S, C } from "../theme.js";

const STATUS = [
  { key: "", label: "All" },
  { key: "expired", label: "Expired" },
  { key: "soon", label: "Expiring soon" },
  { key: "instock", label: "In stock" },
];

export default function SearchBar({ q, setQ, category, setCategory, status, setStatus, catalog }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ position: "relative", marginBottom: 8 }}>
        <input
          style={{ ...S.textInput, paddingLeft: 36, paddingRight: q ? 36 : 10 }}
          placeholder="Search name, brand or purpose (headache, fever…)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
        />
        <span style={{ position: "absolute", left: 11, top: 10, color: C.muted, fontSize: 16 }}>🔍</span>
        {q && (
          <button style={{ ...S.iconBtn, position: "absolute", right: 5, top: 5, width: 28, height: 28, border: "none" }} onClick={() => setQ("")} aria-label="Clear">
            ✕
          </button>
        )}
      </div>
      <div className="chips">
        {STATUS.map((s) => (
          <button key={s.key} style={S.chip(status === s.key)} onClick={() => setStatus(s.key)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="chips">
        <button style={S.chip(!category)} onClick={() => setCategory("")}>
          All categories
        </button>
        {(catalog?.categories || []).map((c) => (
          <button key={c.key} style={S.chip(category === c.key)} onClick={() => setCategory(category === c.key ? "" : c.key)}>
            {c.emoji} {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

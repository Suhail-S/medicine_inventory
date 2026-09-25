import { useState } from "react";
import { S, C } from "../theme.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const pad = (n) => String(n).padStart(2, "0");

/** Initial form state from a unit (or GS1 prefill) object. */
export function unitFormState(u = {}) {
  const [y, m, d] = (u.expiry || "").split("-").map(Number);
  return {
    year: y ? String(y) : "",
    month: m ? String(m) : "",
    day: u.expiryPrecision === "month" || !d ? "" : String(d),
    lot: u.lot || "",
    serial: u.serial || "",
    note: u.note || "",
    count: u.count || 1,
  };
}

/** Form state → API body. */
export function unitFormToBody(f) {
  const y = Number(f.year);
  const m = Number(f.month);
  const d = Number(f.day);
  let expiry = null;
  let expiryPrecision = "day";
  if (y && m) {
    if (d) expiry = `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`;
    else {
      expiry = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
      expiryPrecision = "month";
    }
  }
  return { expiry, expiryPrecision, lot: f.lot.trim() || null, serial: f.serial.trim() || null, note: f.note.trim() || null, count: Number(f.count) || 1 };
}

/** Expiry (month + year, optional day), lot, serial. Controlled: pass `value` and `onChange`. */
export default function UnitForm({ value, onChange, showCount = false, compact = false }) {
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let y = thisYear - 3; y <= thisYear + 10; y++) years.push(y);
  const set = (k, v) => onChange({ ...value, [k]: v });
  const [more, setMore] = useState(!!(value.lot || value.serial || value.note));
  return (
    <div>
      <label style={S.label}>Expiry date</label>
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 0.8fr", gap: 8 }}>
        <select style={S.select} value={value.month} onChange={(e) => set("month", e.target.value)}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select style={S.select} value={value.year} onChange={(e) => set("year", e.target.value)}>
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <input
          style={S.monoInput}
          placeholder="Day"
          inputMode="numeric"
          value={value.day}
          onChange={(e) => set("day", e.target.value.replace(/\D/g, "").slice(0, 2))}
        />
      </div>
      <div style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>Day is optional — packs usually print only month and year.</div>
      {showCount && (
        <div style={{ marginTop: 12 }}>
          <label style={S.label}>How many packs</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button style={S.btn} onClick={() => set("count", Math.max(1, Number(value.count) - 1))} type="button">
              −
            </button>
            <div style={{ fontWeight: 800, fontSize: 20, minWidth: 30, textAlign: "center" }}>{value.count}</div>
            <button style={S.btn} onClick={() => set("count", Math.min(50, Number(value.count) + 1))} type="button">
              +
            </button>
          </div>
        </div>
      )}
      {!more && !compact ? (
        <button style={{ ...S.btnGhost, marginTop: 12 }} onClick={() => setMore(true)} type="button">
          + lot / serial / note
        </button>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
          <div>
            <label style={S.label}>Lot</label>
            <input style={S.monoInput} value={value.lot} onChange={(e) => set("lot", e.target.value)} placeholder="336552" />
          </div>
          <div>
            <label style={S.label}>Serial</label>
            <input style={S.monoInput} value={value.serial} onChange={(e) => set("serial", e.target.value)} placeholder="optional" />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={S.label}>Note</label>
            <input style={S.textInput} value={value.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. opened, bathroom cabinet" />
          </div>
        </div>
      )}
    </div>
  );
}

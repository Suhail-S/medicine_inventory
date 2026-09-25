export const C = {
  bg: "#101113",
  card: "#1A1C1F",
  border: "#2A2D31",
  borderSoft: "#3A3E43",
  text: "#F2F1EC",
  muted: "#8B8E93",
  dim: "#5F6368",
  accent: "var(--accent)",
  accentBg: "var(--accent-bg)",
  accentBorder: "var(--accent-border)",
  accentText: "var(--accent-text)",
  green: "#3DBE8B",
  greenBg: "rgba(61,190,139,0.14)",
  amber: "#F2B84C",
  amberBg: "rgba(242,184,76,0.14)",
  red: "#E2574C",
  redBg: "rgba(226,87,76,0.16)",
};

export const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

/** Colour pair for an expiry status. */
export const statusColor = (status) =>
  ({
    expired: { fg: C.red, bg: C.redBg, label: "Expired" },
    soon: { fg: C.amber, bg: C.amberBg, label: "Expiring soon" },
    ok: { fg: C.green, bg: C.greenBg, label: "OK" },
    unknown: { fg: C.muted, bg: "rgba(139,142,147,0.14)", label: "No expiry" },
    removed: { fg: C.dim, bg: "transparent", label: "Removed" },
    none: { fg: C.dim, bg: "transparent", label: "Out of stock" },
  })[status] || { fg: C.muted, bg: "transparent", label: status };

export const S = {
  app: {
    minHeight: "100vh",
    background: C.bg,
    color: C.text,
    padding: "max(20px, env(safe-area-inset-top)) 16px calc(84px + env(safe-area-inset-bottom))",
    maxWidth: 560,
    margin: "0 auto",
  },
  eyebrow: { fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: C.muted, fontWeight: 600 },
  h1: { fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", margin: "4px 0 2px", lineHeight: 1.1 },
  h2: { fontSize: 18, fontWeight: 800, letterSpacing: "-0.01em", margin: "22px 0 8px" },
  label: { fontSize: 11, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 600, marginBottom: 4, display: "block" },
  card: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "14px 14px 12px", marginBottom: 12 },
  tile: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "12px 14px" },
  tileNum: { fontSize: 26, fontWeight: 800, fontFamily: MONO, lineHeight: 1.1 },
  textInput: { width: "100%", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: "10px 10px", fontSize: 16 },
  monoInput: { width: "100%", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: "10px 10px", fontSize: 16, fontFamily: MONO },
  select: {
    width: "100%",
    background: C.bg,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    color: C.text,
    padding: "10px 28px 10px 10px",
    fontSize: 16,
    backgroundImage:
      "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6'><path d='M0 0l5 6 5-6z' fill='%238B8E93'/></svg>\")",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "right 10px center",
  },
  btn: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, color: C.text, padding: "10px 14px", fontSize: 14, fontWeight: 700 },
  btnPrimary: { background: C.accent, border: `1px solid ${C.accent}`, borderRadius: 10, color: C.bg, padding: "12px 16px", fontSize: 15, fontWeight: 800 },
  btnDanger: { background: C.red, border: `1px solid ${C.red}`, borderRadius: 10, color: "#fff", padding: "10px 14px", fontSize: 14, fontWeight: 800 },
  btnGhost: { background: "none", border: `1px solid ${C.border}`, borderRadius: 8, color: C.muted, padding: "6px 10px", fontSize: 13, fontWeight: 600 },
  iconBtn: {
    background: "none",
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    color: C.muted,
    width: 32,
    height: 32,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 14,
    padding: 0,
  },
  row: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 2px", borderBottom: `1px solid ${C.border}` },
  chip: (on) => ({
    padding: "7px 12px",
    borderRadius: 999,
    border: `1px solid ${on ? C.accent : C.border}`,
    background: on ? C.accentBg : C.card,
    color: on ? C.accent : C.muted,
    fontWeight: 700,
    fontSize: 13,
    whiteSpace: "nowrap",
  }),
  tag: { display: "inline-block", fontSize: 11.5, fontWeight: 700, color: C.accentText, background: C.accentBg, borderRadius: 6, padding: "2px 7px", marginRight: 6, marginBottom: 4 },
  pill: (status) => {
    const c = statusColor(status);
    return { display: "inline-block", fontSize: 11, fontWeight: 800, color: c.fg, background: c.bg, borderRadius: 6, padding: "2px 7px", letterSpacing: "0.02em", whiteSpace: "nowrap" };
  },
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" },
  sheet: {
    background: C.card,
    borderTop: `1px solid ${C.border}`,
    borderRadius: "16px 16px 0 0",
    width: "100%",
    maxWidth: 560,
    maxHeight: "90vh",
    display: "flex",
    flexDirection: "column",
    padding: "14px 16px calc(16px + env(safe-area-inset-bottom))",
  },
  toast: {
    position: "fixed",
    left: "50%",
    bottom: "calc(92px + env(safe-area-inset-bottom))",
    transform: "translateX(-50%)",
    background: C.card,
    border: `1px solid ${C.borderSoft}`,
    borderRadius: 999,
    padding: "10px 16px",
    fontSize: 14,
    fontWeight: 700,
    zIndex: 60,
    boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
    display: "flex",
    gap: 12,
    alignItems: "center",
    animation: "toast-in 0.2s ease-out",
    whiteSpace: "nowrap",
  },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2028-08-31" + month precision → "Aug 2028"; day precision → "31 Aug 2028". */
export function fmtExpiry(iso, precision = "day") {
  if (!iso) return "no expiry";
  const [y, m, d] = iso.split("-").map(Number);
  if (precision === "month") return `${MONTHS[m - 1]} ${y}`;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => isoDate(new Date());

/** Days between today and an ISO date, as a short label. */
export function fmtDays(iso) {
  if (!iso) return "";
  const days = Math.round((Date.parse(iso + "T00:00:00") - Date.parse(todayKey() + "T00:00:00")) / 86400000);
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} ago`;
  if (days === 0) return "today";
  if (days < 60) return `in ${days} day${days === 1 ? "" : "s"}`;
  const months = Math.round(days / 30);
  return `in ${months} month${months === 1 ? "" : "s"}`;
}

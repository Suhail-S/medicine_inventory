// Expiry status helpers. Dates are ISO "YYYY-MM-DD" strings compared lexicographically — no time zones.

export const DEFAULT_SOON_DAYS = 90;

const pad = (n) => String(n).padStart(2, "0");
export const isoToday = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isIsoDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
export const dateOrToday = (s) => (isIsoDate(s) ? s : isoToday());

/** Whole days from `today` to `expiry` (negative when already past). */
export function daysUntil(expiry, today) {
  if (!isIsoDate(expiry)) return null;
  const a = Date.parse(today + "T00:00:00Z");
  const b = Date.parse(expiry + "T00:00:00Z");
  return Math.round((b - a) / 86400000);
}

/** "expired" | "soon" | "ok" | "unknown". A pack is fine on its expiry date and expired the day after. */
export function expiryStatus(expiry, today, soonDays = DEFAULT_SOON_DAYS) {
  const d = daysUntil(expiry, today);
  if (d == null) return "unknown";
  if (d < 0) return "expired";
  if (d <= soonDays) return "soon";
  return "ok";
}

const RANK = { expired: 0, soon: 1, ok: 2, unknown: 3, none: 4 };
export const statusRank = (s) => RANK[s] ?? 9;

/** The most urgent status among units ([{expiry}] or statuses). "none" for an empty list. */
export function worstStatus(units, today, soonDays = DEFAULT_SOON_DAYS) {
  let worst = "none";
  for (const u of units) {
    const s = typeof u === "string" ? u : expiryStatus(u.expiry, today, soonDays);
    if (RANK[s] < RANK[worst]) worst = s;
  }
  return worst;
}

/** Earliest known expiry among units, or null. */
export function nearestExpiry(units) {
  let best = null;
  for (const u of units) if (isIsoDate(u.expiry) && (best == null || u.expiry < best)) best = u.expiry;
  return best;
}

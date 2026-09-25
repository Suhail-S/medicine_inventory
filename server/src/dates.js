// Expiry dates as printed on packs ("EXP 08 2028", "08/28", "Aug 2028", "2028-08-31") → ISO + precision.
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad2 = (n) => String(n).padStart(2, "0");
const year4 = (y) => (y < 100 ? 2000 + y : y);

/** Returns { iso: "YYYY-MM-DD", precision: "day"|"month" } or null. Years 2000-2099 only. */
export function parsePrintedDate(input) {
  if (!input) return null;
  let s = String(input).trim().toLowerCase();
  s = s.replace(/^(exp(iry|ires|\.)?|best before|use by|bbe|ex)\s*[:.]?\s*/i, "").replace(/[()]/g, " ").trim();
  if (!s) return null;
  let m;
  // ISO-like: 2028-08-31, 2028/08/31, 2028.08.31, 2028-08
  if ((m = s.match(/^(20\d\d)[-/. ](\d{1,2})(?:[-/. ](\d{1,2}))?$/))) return build(+m[1], +m[2], m[3] ? +m[3] : 0);
  // day month year with names: 31 aug 2028, 31-aug-28
  if ((m = s.match(/^(\d{1,2})[-/. ]?([a-z]{3,4})[-/. ]?(\d{2}|20\d\d)$/))) return build(year4(+m[3]), MONTHS[m[2]], +m[1]);
  // month name year: aug 2028, aug28, august 2028
  if ((m = s.match(/^([a-z]{3,9})[-/. ]?(\d{2}|20\d\d)$/))) return build(year4(+m[2]), MONTHS[m[1].slice(0, 4) in MONTHS ? m[1].slice(0, 4) : m[1].slice(0, 3)], 0);
  // numeric day month year: 31/08/2028, 31.08.28
  if ((m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|20\d\d)$/))) return build(year4(+m[3]), +m[2], +m[1]);
  // month year: 08/2028, 08 2028, 08-28, 0828 (MMYY)
  if ((m = s.match(/^(\d{1,2})[-/. ](\d{2}|20\d\d)$/))) return build(year4(+m[2]), +m[1], 0);
  if ((m = s.match(/^(\d{2})(\d{2})$/))) return build(year4(+m[2]), +m[1], 0);
  // GS1 YYMMDD
  if ((m = s.match(/^(\d{2})(\d{2})(\d{2})$/))) return build(year4(+m[1]), +m[2], +m[3]);
  return null;
}

function build(y, mo, d) {
  if (!y || !mo || mo < 1 || mo > 12 || y < 2000 || y > 2099) return null;
  if (!d) return { iso: `${y}-${pad2(mo)}-${pad2(lastDay(y, mo))}`, precision: "month" };
  if (d < 1 || d > lastDay(y, mo)) return null;
  return { iso: `${y}-${pad2(mo)}-${pad2(d)}`, precision: "day" };
}

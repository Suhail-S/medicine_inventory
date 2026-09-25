// GS1 barcode helpers: GTIN normalisation and parsing of GS1 element strings
// (DataMatrix / GS1-128 / GS1 QR / Digital Link) as printed on medicine packs.

const GS = "\u001d";

/** Digits only; returns "" when the input is not a plain number. */
const digitsOnly = (s) => String(s ?? "").replace(/\D/g, "");

/** GS1 mod-10 check digit for a digit string WITHOUT its check digit. */
export function checkDigit(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * Normalise an EAN-8 / UPC-A / EAN-13 / GTIN-14 to the 14-digit catalog key.
 * → { key14, kind, valid } or { key14: null } when the input is not a GTIN.
 * An invalid check digit still yields a key (the user may override) but valid=false.
 */
export function normalizeGtin(input) {
  const d = digitsOnly(input);
  const raw = String(input ?? "").trim();
  if (d !== raw.replace(/[\s-]/g, "")) return { key14: null, kind: null, valid: false };
  const kinds = { 8: "ean8", 12: "upca", 13: "ean13", 14: "gtin14" };
  const kind = kinds[d.length];
  if (!kind) return { key14: null, kind: null, valid: false };
  const valid = checkDigit(d.slice(0, -1)) === d.slice(-1);
  return { key14: d.padStart(14, "0"), kind, valid };
}

// Application identifiers we understand. fixed → exact length; variable → max length, ends at GS.
const FIXED = { "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2, "7003": 10 };
const VARIABLE = { "10": 20, "21": 20, "22": 20, "30": 8, "37": 8, "240": 30, "241": 30, "8200": 70 };
for (let i = 90; i <= 99; i++) VARIABLE[String(i)] = 30;
for (let i = 710; i <= 714; i++) VARIABLE[String(i)] = 20;
for (let i = 4100; i <= 4199; i++) FIXED[String(i)] = 13;

const SYMBOLOGY_PREFIX = /^\](d2|Q3|C1|e0|d1|Q1|C0|d0|E0|E4)/;

/** Last day of a month (m = 1..12). */
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad2 = (n) => String(n).padStart(2, "0");

/**
 * GS1 date YYMMDD → { iso: "YYYY-MM-DD", precision: "day" | "month" }.
 * DD = 00 means "end of month". Century per GS1 General Specifications 7.12.
 */
export function gs1Date(yymmdd, today = new Date()) {
  const d = digitsOnly(yymmdd);
  if (d.length !== 6) return null;
  const yy = Number(d.slice(0, 2));
  const mm = Number(d.slice(2, 4));
  const dd = Number(d.slice(4, 6));
  if (mm < 1 || mm > 12) return null;
  const nowYear = today.getUTCFullYear();
  const nowYY = nowYear % 100;
  const century = Math.floor(nowYear / 100) * 100;
  const diff = yy - nowYY;
  let year = century + yy;
  if (diff >= 51 && diff <= 99) year -= 100;
  else if (diff >= -99 && diff <= -50) year += 100;
  if (dd === 0) return { iso: `${year}-${pad2(mm)}-${pad2(lastDay(year, mm))}`, precision: "month" };
  if (dd > lastDay(year, mm)) return null;
  return { iso: `${year}-${pad2(mm)}-${pad2(dd)}`, precision: "day" };
}

/** Turn the human-readable "(01)0385…(17)280800(10)336552" form into the GS-separated element string. */
function fromHri(text) {
  const parts = [];
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m;
  while ((m = re.exec(text))) parts.push([m[1], m[2].trim()]);
  if (!parts.length) return null;
  return parts.map(([ai, v]) => ai + v + (VARIABLE[ai] ? GS : "")).join("");
}

/** GS1 Digital Link URL (https://id.gs1.org/01/…/10/…?17=…) → element string. */
function fromDigitalLink(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const segs = url.pathname.split("/").filter(Boolean);
  const i = segs.indexOf("01");
  if (i < 0 || !segs[i + 1]) return null;
  let out = "01" + digitsOnly(segs[i + 1]).padStart(14, "0");
  for (let j = i + 2; j + 1 < segs.length; j += 2) out += segs[j] + decodeURIComponent(segs[j + 1]) + (VARIABLE[segs[j]] ? GS : "");
  for (const [k, v] of url.searchParams) if (/^\d{2,4}$/.test(k)) out += k + v + (VARIABLE[k] ? GS : "");
  return out;
}

/** Bytes / string from a scanner → plain element string plus whether it declared itself GS1. */
export function toElementString(raw) {
  let s = raw instanceof Uint8Array ? String.fromCharCode(...raw) : String(raw ?? "");
  s = s.replace(/<GS>/gi, GS).replace(/\\u001d|\\x1d/gi, GS).replace(/\u241d/g, GS).trim();
  let declaredGs1 = false;
  const m = s.match(SYMBOLOGY_PREFIX);
  if (m) {
    declaredGs1 = ["d2", "Q3", "C1", "e0"].includes(m[1]);
    s = s.slice(m[0].length);
  }
  if (/^https?:\/\//i.test(s)) {
    const dl = fromDigitalLink(s);
    if (dl) return { s: dl, declaredGs1: true, isUrl: true };
    return { s, declaredGs1: false, isUrl: true };
  }
  if (/^\(\d{2,4}\)/.test(s)) {
    const h = fromHri(s);
    if (h) return { s: h, declaredGs1: true };
  }
  return { s, declaredGs1 };
}

/**
 * Parse a GS1 element string. Works on: raw scanner bytes with FNC1/GS, HRI "(01)…", Digital Link URLs.
 * Returns { isGs1, gtin, key14, expiry, expiryPrecision, lot, serial, productionDate, bestBefore, ais, tail }.
 */
export function parseGs1(raw, today = new Date()) {
  const { s, declaredGs1, isUrl } = toElementString(raw);
  const ais = {};
  let i = 0;
  let tail = "";
  const looksNumeric = /^\d+/.test(s);
  if (looksNumeric) {
    while (i < s.length) {
      if (s[i] === GS) {
        i++;
        continue;
      }
      let ai = null;
      for (const len of [2, 3, 4]) {
        const cand = s.slice(i, i + len);
        if (FIXED[cand] !== undefined || VARIABLE[cand] !== undefined) {
          ai = cand;
          break;
        }
      }
      if (!ai) {
        tail = s.slice(i);
        break;
      }
      i += ai.length;
      let value;
      if (FIXED[ai] !== undefined) {
        value = s.slice(i, i + FIXED[ai]);
        i += FIXED[ai];
      } else {
        const end = s.indexOf(GS, i);
        value = end < 0 ? s.slice(i) : s.slice(i, end);
        value = value.slice(0, VARIABLE[ai]);
        i = end < 0 ? s.length : end + 1;
      }
      if (ais[ai] === undefined) ais[ai] = value;
    }
  }
  const gtinRaw = ais["01"];
  const gtin = gtinRaw && /^\d{14}$/.test(gtinRaw) ? gtinRaw : null;
  const isGs1 = !!gtin && (declaredGs1 || Object.keys(ais).length > 1 || s.includes(GS));
  if (!isGs1) {
    // plain retail barcode or free text
    const g = normalizeGtin(s);
    return {
      isGs1: false,
      isUrl: !!isUrl,
      gtin: g.key14,
      key14: g.key14,
      kind: g.kind,
      valid: g.valid,
      expiry: null,
      expiryPrecision: null,
      lot: null,
      serial: null,
      productionDate: null,
      bestBefore: null,
      ais,
      tail: g.key14 ? "" : s,
      text: s,
    };
  }
  const exp = ais["17"] ? gs1Date(ais["17"], today) : null;
  const prod = ais["11"] ? gs1Date(ais["11"], today) : null;
  const best = ais["15"] ? gs1Date(ais["15"], today) : null;
  const g = normalizeGtin(gtin);
  return {
    isGs1: true,
    isUrl: !!isUrl,
    gtin,
    key14: g.key14,
    kind: "gtin14",
    valid: g.valid,
    expiry: exp?.iso ?? null,
    expiryPrecision: exp?.precision ?? null,
    lot: ais["10"] || null,
    serial: ais["21"] || null,
    productionDate: prod?.iso ?? null,
    bestBefore: best?.iso ?? null,
    ais,
    tail,
    text: s,
  };
}

/** Classify any scanned/typed input for the API: GTIN (from GS1 or plain) or free text keyed as raw:<text>. */
export function classifyScan(raw, today = new Date()) {
  const p = parseGs1(raw, today);
  if (p.key14) {
    const display = p.isGs1 ? p.gtin : String(p.text).replace(/[\s-]/g, "");
    return { ...p, key14: p.key14, display, kind: p.isGs1 ? "datamatrix" : p.kind };
  }
  const text = String(p.text || "").trim();
  if (!text) return null;
  return { ...p, key14: "raw:" + text.slice(0, 200), display: text.slice(0, 200), kind: p.isUrl ? "qr" : "manual", valid: true };
}

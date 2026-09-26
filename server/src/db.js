import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { expiryStatus, worstStatus, nearestExpiry, statusRank, DEFAULT_SOON_DAYS } from "./expiry.js";
import { cleanCategory, cleanForm, cleanTags, cleanText } from "./catalog.js";

const DB_PATH = process.env.DB_PATH || path.resolve("data/medicine.db");
if (DB_PATH !== ":memory:") fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// All statements are CREATE ... IF NOT EXISTS: safe to run on every start against live data.
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  -- one row per kind of medicine (the catalog)
  CREATE TABLE IF NOT EXISTS products (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    brand      TEXT NOT NULL DEFAULT '',
    generic    TEXT NOT NULL DEFAULT '',      -- what it is: active ingredient / generic name ("Paracetamol", "Isotonic sea water")
    person     TEXT NOT NULL DEFAULT '',      -- who it was originally for ("Suhail"), empty = nobody in particular
    prescription TEXT NOT NULL DEFAULT '',    -- what the doctor prescribed: dose / how often / how long, empty if none
    strength   TEXT NOT NULL DEFAULT '',
    form       TEXT NOT NULL DEFAULT 'other',
    category   TEXT NOT NULL DEFAULT 'other',
    tags       TEXT NOT NULL DEFAULT '',      -- lower-case, comma separated: "headache,fever"
    notes      TEXT NOT NULL DEFAULT '',
    image_url  TEXT,
    source     TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- several barcodes (manufacturer GTIN, pharmacy sticker…) can point at one product
  CREATE TABLE IF NOT EXISTS barcodes (
    code14     TEXT PRIMARY KEY,               -- normalised GTIN-14, or "raw:<text>" for non-GTIN codes
    display    TEXT NOT NULL,                  -- as printed / typed
    kind       TEXT NOT NULL,                  -- ean13|upca|ean8|gtin14|datamatrix|qr|manual
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS barcodes_product ON barcodes(product_id);

  -- one row per physical pack. Nothing removes a row automatically: removed_at is set only by the user.
  CREATE TABLE IF NOT EXISTS units (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id       INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    expiry           TEXT,                     -- YYYY-MM-DD, null = unknown
    expiry_precision TEXT NOT NULL DEFAULT 'day',
    lot              TEXT,
    serial           TEXT,
    note             TEXT,
    added_at         TEXT NOT NULL DEFAULT (datetime('now')),
    removed_at       TEXT,
    removed_reason   TEXT
  );
  CREATE INDEX IF NOT EXISTS units_active ON units(product_id, removed_at);

  CREATE TABLE IF NOT EXISTS lookup_cache (
    code       TEXT PRIMARY KEY,
    json       TEXT NOT NULL,
    fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// ---- migrations for columns added after the first release (additive only) ----
{
  const cols = db.prepare("PRAGMA table_info(products)").all().map((c) => c.name);
  if (!cols.includes("generic")) {
    db.exec("ALTER TABLE products ADD COLUMN generic TEXT NOT NULL DEFAULT ''");
    console.log("migration: products.generic added");
  }
  if (!cols.includes("person")) {
    db.exec("ALTER TABLE products ADD COLUMN person TEXT NOT NULL DEFAULT ''");
    db.exec("ALTER TABLE products ADD COLUMN prescription TEXT NOT NULL DEFAULT ''");
    console.log("migration: products.person / prescription added");
  }
}

// ---- helpers ----
let txDepth = 0;
/** Run fn inside a transaction. Nested calls join the outer transaction. */
export function transaction(fn) {
  if (txDepth > 0) return fn();
  db.exec("BEGIN");
  txDepth++;
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    txDepth--;
  }
}

const tagsToArray = (s) => (s ? s.split(",").filter(Boolean) : []);

export const rowToProduct = (r) =>
  r && {
    id: r.id,
    name: r.name,
    brand: r.brand,
    generic: r.generic || "",
    person: r.person || "",
    prescription: r.prescription || "",
    strength: r.strength,
    form: r.form,
    category: r.category,
    tags: tagsToArray(r.tags),
    notes: r.notes,
    imageUrl: r.image_url,
    source: r.source,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };

export const rowToUnit = (r, today, soonDays = DEFAULT_SOON_DAYS) =>
  r && {
    id: r.id,
    productId: r.product_id,
    expiry: r.expiry,
    expiryPrecision: r.expiry_precision,
    lot: r.lot,
    serial: r.serial,
    note: r.note,
    addedAt: r.added_at,
    removedAt: r.removed_at,
    removedReason: r.removed_reason,
    status: r.removed_at ? "removed" : expiryStatus(r.expiry, today, soonDays),
  };

export const rowToBarcode = (r) => r && { code14: r.code14, display: r.display, kind: r.kind, productId: r.product_id };

export const getProduct = (id) => rowToProduct(db.prepare("SELECT * FROM products WHERE id = ?").get(id));
export const getUnit = (id, today, soonDays) => rowToUnit(db.prepare("SELECT * FROM units WHERE id = ?").get(id), today, soonDays);
export const findBarcode = (code14) => rowToBarcode(db.prepare("SELECT * FROM barcodes WHERE code14 = ?").get(code14));
export const findProductByCode = (code14) => {
  const b = findBarcode(code14);
  return b ? getProduct(b.productId) : null;
};

export const barcodesFor = (productId) =>
  db.prepare("SELECT * FROM barcodes WHERE product_id = ? ORDER BY created_at").all(productId).map(rowToBarcode);

export const activeUnits = (productId, today, soonDays) =>
  db
    .prepare("SELECT * FROM units WHERE product_id = ? AND removed_at IS NULL ORDER BY expiry IS NULL, expiry, id")
    .all(productId)
    .map((r) => rowToUnit(r, today, soonDays));

export const removedUnits = (productId, today, soonDays, limit = 20) =>
  db
    .prepare("SELECT * FROM units WHERE product_id = ? AND removed_at IS NOT NULL ORDER BY removed_at DESC LIMIT ?")
    .all(productId, limit)
    .map((r) => rowToUnit(r, today, soonDays));

/** Card view of a product: stock count, nearest expiry, worst status. */
export function productSummary(product, today, soonDays = DEFAULT_SOON_DAYS) {
  const p = typeof product === "number" ? getProduct(product) : product;
  if (!p) return null;
  const units = activeUnits(p.id, today, soonDays);
  return {
    ...p,
    qty: units.length,
    nearestExpiry: nearestExpiry(units),
    status: worstStatus(units, today, soonDays),
    expiredCount: units.filter((u) => u.status === "expired").length,
    soonCount: units.filter((u) => u.status === "soon").length,
    barcodes: barcodesFor(p.id).map((b) => b.display),
  };
}

export function productDetail(id, today, soonDays = DEFAULT_SOON_DAYS) {
  const s = productSummary(id, today, soonDays);
  if (!s) return null;
  return {
    ...s,
    aliases: barcodesFor(id),
    units: activeUnits(id, today, soonDays),
    removed: removedUnits(id, today, soonDays),
  };
}

/** Products matching a free-text query and/or category; status filter applied after summarising. */
export function listProducts({ q = "", category = "", status = "", today, soonDays = DEFAULT_SOON_DAYS, inStockOnly = false } = {}) {
  const where = [];
  const args = [];
  const needle = String(q || "").trim().toLowerCase();
  if (needle) {
    where.push("(lower(name) LIKE ? OR lower(brand) LIKE ? OR lower(generic) LIKE ? OR lower(tags) LIKE ? OR lower(strength) LIKE ? OR lower(notes) LIKE ? OR lower(category) LIKE ? OR lower(form) LIKE ? OR lower(person) LIKE ? OR lower(prescription) LIKE ?)");
    const like = `%${needle}%`;
    args.push(like, like, like, like, like, like, like, like, like, like);
  }
  if (category) {
    where.push("category = ?");
    args.push(category);
  }
  const sql = `SELECT * FROM products ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY lower(name)`;
  let out = db.prepare(sql).all(...args).map((r) => productSummary(rowToProduct(r), today, soonDays));
  if (status) out = out.filter((p) => (status === "instock" ? p.qty > 0 : p.status === status));
  else if (inStockOnly) out = out.filter((p) => p.qty > 0);
  out.sort((a, b) => statusRank(a.status) - statusRank(b.status) || a.name.localeCompare(b.name));
  return out;
}

const productFields = (body = {}) => ({
  name: cleanText(body.name, 120),
  brand: cleanText(body.brand, 80),
  generic: cleanText(body.generic, 120),
  person: cleanText(body.person, 40),
  prescription: cleanText(body.prescription, 500),
  strength: cleanText(body.strength, 60),
  form: cleanForm(body.form),
  category: cleanCategory(body.category),
  tags: cleanTags(body.tags).join(","),
  notes: cleanText(body.notes, 1000),
  image_url: body.imageUrl ? cleanText(body.imageUrl, 500) : null,
  source: cleanText(body.source || "manual", 20) || "manual",
});

export function createProduct(body) {
  const f = productFields(body);
  if (!f.name) {
    const e = new Error("name is required");
    e.status = 400;
    throw e;
  }
  const r = db
    .prepare("INSERT INTO products (name, brand, generic, person, prescription, strength, form, category, tags, notes, image_url, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(f.name, f.brand, f.generic, f.person, f.prescription, f.strength, f.form, f.category, f.tags, f.notes, f.image_url, f.source);
  return Number(r.lastInsertRowid);
}

export function updateProduct(id, body) {
  const cur = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!cur) return null;
  const merged = { ...rowToProduct(cur), ...body };
  if (body.tags === undefined) merged.tags = tagsToArray(cur.tags);
  const f = productFields(merged);
  if (!f.name) {
    const e = new Error("name is required");
    e.status = 400;
    throw e;
  }
  db.prepare(
    "UPDATE products SET name=?, brand=?, generic=?, person=?, prescription=?, strength=?, form=?, category=?, tags=?, notes=?, image_url=?, updated_at=datetime('now') WHERE id=?"
  ).run(f.name, f.brand, f.generic, f.person, f.prescription, f.strength, f.form, f.category, f.tags, f.notes, f.image_url, id);
  return getProduct(id);
}

export function addBarcode(productId, { code14, display, kind }) {
  const existing = findBarcode(code14);
  if (existing) {
    if (existing.productId === productId) return existing;
    const other = getProduct(existing.productId);
    const e = new Error(`barcode already belongs to "${other?.name ?? existing.productId}"`);
    e.status = 409;
    e.product = other;
    throw e;
  }
  db.prepare("INSERT INTO barcodes (code14, display, kind, product_id) VALUES (?, ?, ?, ?)").run(code14, display, kind || "manual", productId);
  return findBarcode(code14);
}

const cleanExpiry = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const cleanPrecision = (v) => (v === "month" ? "month" : "day");

export function addUnits(productId, body = {}) {
  const count = Math.min(Math.max(Number(body.count) || 1, 1), 50);
  const ins = db.prepare("INSERT INTO units (product_id, expiry, expiry_precision, lot, serial, note) VALUES (?, ?, ?, ?, ?, ?)");
  const ids = [];
  transaction(() => {
    for (let i = 0; i < count; i++) {
      const r = ins.run(
        productId,
        cleanExpiry(body.expiry),
        cleanPrecision(body.expiryPrecision),
        body.lot ? cleanText(body.lot, 40) : null,
        body.serial ? cleanText(body.serial, 40) : null,
        body.note ? cleanText(body.note, 200) : null
      );
      ids.push(Number(r.lastInsertRowid));
    }
  });
  return ids;
}

export function updateUnit(id, body = {}) {
  const cur = db.prepare("SELECT * FROM units WHERE id = ?").get(id);
  if (!cur) return null;
  db.prepare("UPDATE units SET expiry=?, expiry_precision=?, lot=?, serial=?, note=? WHERE id=?").run(
    body.expiry !== undefined ? cleanExpiry(body.expiry) : cur.expiry,
    body.expiryPrecision !== undefined ? cleanPrecision(body.expiryPrecision) : cur.expiry_precision,
    body.lot !== undefined ? (body.lot ? cleanText(body.lot, 40) : null) : cur.lot,
    body.serial !== undefined ? (body.serial ? cleanText(body.serial, 40) : null) : cur.serial,
    body.note !== undefined ? (body.note ? cleanText(body.note, 200) : null) : cur.note,
    id
  );
  return db.prepare("SELECT * FROM units WHERE id = ?").get(id);
}

/** Expired + expiring-soon packs across all products, joined with product name. */
export function expiringUnits(today, soonDays = DEFAULT_SOON_DAYS) {
  const rows = db
    .prepare(
      `SELECT u.*, p.name AS product_name, p.strength AS product_strength, p.form AS product_form, p.category AS product_category,
              p.image_url AS product_image, p.person AS product_person
         FROM units u JOIN products p ON p.id = u.product_id
        WHERE u.removed_at IS NULL AND u.expiry IS NOT NULL
        ORDER BY u.expiry, p.name`
    )
    .all();
  const expired = [];
  const soon = [];
  for (const r of rows) {
    const u = {
      ...rowToUnit(r, today, soonDays),
      productName: r.product_name,
      productStrength: r.product_strength,
      productForm: r.product_form,
      productCategory: r.product_category,
      productImageUrl: r.product_image,
      productPerson: r.product_person || "",
    };
    if (u.status === "expired") expired.push(u);
    else if (u.status === "soon") soon.push(u);
  }
  const totals = db.prepare("SELECT COUNT(*) AS units, COUNT(DISTINCT product_id) AS products FROM units WHERE removed_at IS NULL").get();
  return { expired, soon, counts: { expired: expired.length, soon: soon.length, units: totals.units, products: totals.products } };
}

export const cacheGet = (code) => {
  const r = db.prepare("SELECT json, fetched_at FROM lookup_cache WHERE code = ?").get(code);
  if (!r) return undefined;
  try {
    return { value: JSON.parse(r.json), fetchedAt: r.fetched_at };
  } catch {
    return undefined;
  }
};
export const cacheSet = (code, value) =>
  db.prepare("INSERT OR REPLACE INTO lookup_cache (code, json, fetched_at) VALUES (?, ?, datetime('now'))").run(code, JSON.stringify(value ?? null));

// words that say what kind of product it is, not which one — ignored when comparing names
const STOP = new Set("syrup tablets tablet capsules capsule drops drop spray cream gel ointment solution vials vial sachets sachet powder lozenges suspension oral nasal eye ear kids baby children adult forte extra plus mg ml g lab single dose the and for with".split(" "));
const tokens = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w));

/** Products whose name (or generic) shares most words with the given one; best first. */
export function similarProducts({ name, generic, strength }, today, soonDays = DEFAULT_SOON_DAYS, limit = 3) {
  const qn = tokens(name);
  const qg = tokens(generic);
  if (!qn.length && !qg.length) return [];
  const out = [];
  for (const r of db.prepare("SELECT * FROM products").all()) {
    const pn = tokens(r.name);
    const pg = tokens(r.generic);
    let score = 0;
    if (qn.length && pn.length) {
      const hit = qn.filter((w) => pn.includes(w)).length;
      score = Math.max(score, hit / Math.max(qn.length, pn.length));
      if (pn[0] === qn[0]) score = Math.max(score, 0.6); // same first word (brand) is a strong hint
    }
    if (qg.length && pg.length) {
      const hit = qg.filter((w) => pg.includes(w)).length;
      score = Math.max(score, 0.9 * (hit / Math.max(qg.length, pg.length)));
    }
    if (score >= 0.55) {
      const sameStrength = strength && r.strength && tokens(strength).join(" ") === tokens(r.strength).join(" ");
      out.push({ score: score + (sameStrength ? 0.1 : 0), product: productSummary(rowToProduct(r), today, soonDays) });
    }
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({ ...x.product, score: Math.round(x.score * 100) / 100 }));
}

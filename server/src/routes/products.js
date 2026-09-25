import { Router } from "express";
import {
  db, transaction, listProducts, productDetail, productSummary, getProduct, createProduct, updateProduct,
  addBarcode, addUnits, barcodesFor, activeUnits, similarProducts, findProductByCode,
} from "../db.js";
import { classifyScan } from "../gs1.js";
import { saveImage, deleteImage, imagePath } from "../images.js";
import { dateOrToday } from "../expiry.js";
import { soonDaysOf, idOf, httpError } from "./util.js";

export const products = Router();

const ctx = (req) => ({ today: dateOrToday(req.query.today ?? req.body?.today), soonDays: soonDaysOf(req.query.soonDays ?? req.body?.soonDays) });

products.get("/api/products", (req, res) => {
  const { today, soonDays } = ctx(req);
  res.json(
    listProducts({
      q: req.query.q,
      category: req.query.category,
      status: req.query.status,
      inStockOnly: req.query.all !== "1",
      today,
      soonDays,
    })
  );
});

/** Create a product, optionally with its first barcode and first pack, in one transaction. */
products.post("/api/products", (req, res, next) => {
  try {
    const { today, soonDays } = ctx(req);
    const body = req.body || {};
    // one `barcode` or several `barcodes` (box code + pharmacy sticker) — all point at this product.
    // If one of them already belongs to another medicine (someone else just added it), refuse and
    // point at that medicine so the client can add the pack there instead of creating a duplicate.
    const list = [...(Array.isArray(body.barcodes) ? body.barcodes : []), ...(body.barcode?.display ? [body.barcode] : [])]
      .map((b) => (b?.display ? { ...b, c: classifyScan(b.display) } : null))
      .filter((b) => b?.c);
    for (const b of list) {
      const owner = findProductByCode(b.c.key14);
      if (owner) return res.status(409).json({ error: `barcode ${b.c.display} already belongs to "${owner.name}"`, product: productSummary(owner, today, soonDays) });
    }
    const id = transaction(() => {
      const pid = createProduct(body);
      for (const b of list) addBarcode(pid, { code14: b.c.key14, display: b.c.display, kind: b.kind || b.c.kind });
      if (body.unit) addUnits(pid, body.unit);
      if (body.imageData) saveImage(pid, body.imageData);
      return pid;
    });
    res.status(201).json(productDetail(id, today, soonDays));
  } catch (e) {
    next(e);
  }
});

/** Duplicate guard for the new-medicine form: ?name=&generic=&strength= */
products.get("/api/products/similar", (req, res) => {
  const { today, soonDays } = ctx(req);
  res.json(similarProducts({ name: req.query.name, generic: req.query.generic, strength: req.query.strength }, today, soonDays));
});

products.get("/api/products/:id", (req, res) => {
  const { today, soonDays } = ctx(req);
  const d = productDetail(idOf(req.params.id), today, soonDays);
  if (!d) return res.status(404).json({ error: "product not found" });
  res.json(d);
});

products.patch("/api/products/:id", (req, res, next) => {
  try {
    const { today, soonDays } = ctx(req);
    const id = idOf(req.params.id);
    if (!updateProduct(id, req.body || {})) return res.status(404).json({ error: "product not found" });
    if (req.body?.imageData) saveImage(id, req.body.imageData);
    res.json(productDetail(id, today, soonDays));
  } catch (e) {
    next(e);
  }
});

products.delete("/api/products/:id", (req, res) => {
  const id = idOf(req.params.id);
  if (!getProduct(id)) return res.status(404).json({ error: "product not found" });
  const active = activeUnits(id, dateOrToday()).length;
  if (active && req.query.force !== "1") return res.status(409).json({ error: `${active} pack(s) still in stock`, active });
  db.prepare("DELETE FROM products WHERE id = ?").run(id);
  deleteImage(id);
  res.json({ ok: true });
});

/** The stored front-of-box picture (small JPEG). */
products.get("/api/products/:id/image", (req, res) => {
  const file = imagePath(idOf(req.params.id));
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.sendFile(file, (err) => err && res.status(404).json({ error: "no image" }));
});

products.get("/api/products/:id/barcodes", (req, res) => res.json(barcodesFor(idOf(req.params.id))));

products.post("/api/products/:id/barcodes", (req, res, next) => {
  try {
    const id = idOf(req.params.id);
    if (!getProduct(id)) return res.status(404).json({ error: "product not found" });
    const c = classifyScan(req.body?.display ?? req.body?.raw);
    if (!c) throw httpError(400, "bad barcode");
    const b = addBarcode(id, { code14: c.key14, display: c.display, kind: req.body?.kind || c.kind });
    res.status(201).json(b);
  } catch (e) {
    if (e.status === 409) return res.status(409).json({ error: e.message, product: e.product });
    next(e);
  }
});

products.delete("/api/products/:id/barcodes/:code14", (req, res) => {
  const r = db.prepare("DELETE FROM barcodes WHERE product_id = ? AND code14 = ?").run(idOf(req.params.id), req.params.code14);
  if (!r.changes) return res.status(404).json({ error: "barcode not found" });
  res.json({ ok: true });
});

products.post("/api/products/:id/units", (req, res, next) => {
  try {
    const { today, soonDays } = ctx(req);
    const id = idOf(req.params.id);
    if (!getProduct(id)) return res.status(404).json({ error: "product not found" });
    const ids = addUnits(id, req.body || {});
    res.status(201).json({ ids, product: productDetail(id, today, soonDays) });
  } catch (e) {
    next(e);
  }
});

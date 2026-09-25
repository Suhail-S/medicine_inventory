import { Router } from "express";
import { classifyScan } from "../gs1.js";
import { findProductByCode, productSummary, activeUnits } from "../db.js";
import { lookupOnline } from "../lookup.js";
import { dateOrToday } from "../expiry.js";
import { soonDaysOf } from "./util.js";

export const scan = Router();

/** Decode a scanned/typed code and say what we know about it. */
scan.post("/api/scan", async (req, res, next) => {
  try {
    const { raw, today: t, soonDays: sd, lookup: wantLookup = true } = req.body || {};
    const today = dateOrToday(t);
    const soonDays = soonDaysOf(sd);
    const c = classifyScan(raw, new Date(today + "T12:00:00Z"));
    if (!c) return res.status(400).json({ error: "nothing to decode" });
    const product = findProductByCode(c.key14);
    const out = {
      code: { key14: c.key14, display: c.display, kind: c.kind, valid: c.valid, isGs1: c.isGs1 },
      gs1: c.isGs1 ? { expiry: c.expiry, expiryPrecision: c.expiryPrecision, lot: c.lot, serial: c.serial, productionDate: c.productionDate } : null,
      product: product ? productSummary(product, today, soonDays) : null,
      units: product ? activeUnits(product.id, today, soonDays) : [],
      lookup: null,
    };
    if (!product && wantLookup) out.lookup = await lookupOnline(c.key14);
    res.json(out);
  } catch (e) {
    next(e);
  }
});

scan.get("/api/lookup/:code", async (req, res, next) => {
  try {
    const c = classifyScan(req.params.code);
    if (!c) return res.status(400).json({ error: "bad code" });
    res.json({ code: c.key14, lookup: await lookupOnline(c.key14, { force: req.query.force === "1" }) });
  } catch (e) {
    next(e);
  }
});

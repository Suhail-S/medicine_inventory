import { Router } from "express";
import { db, getUnit, updateUnit, productDetail } from "../db.js";
import { cleanReason } from "../catalog.js";
import { dateOrToday } from "../expiry.js";
import { soonDaysOf, idOf } from "./util.js";

export const units = Router();

const ctx = (req) => ({ today: dateOrToday(req.query.today ?? req.body?.today), soonDays: soonDaysOf(req.query.soonDays ?? req.body?.soonDays) });

units.patch("/api/units/:id", (req, res) => {
  const { today, soonDays } = ctx(req);
  const id = idOf(req.params.id);
  if (!updateUnit(id, req.body || {})) return res.status(404).json({ error: "pack not found" });
  const u = getUnit(id, today, soonDays);
  res.json({ unit: u, product: productDetail(u.productId, today, soonDays) });
});

/** Take a pack out of stock (used up, thrown out because expired, …). The only way a pack leaves stock. */
units.post("/api/units/:id/remove", (req, res) => {
  const { today, soonDays } = ctx(req);
  const id = idOf(req.params.id);
  const cur = getUnit(id, today, soonDays);
  if (!cur) return res.status(404).json({ error: "pack not found" });
  if (cur.removedAt) return res.status(409).json({ error: "already removed" });
  db.prepare("UPDATE units SET removed_at = datetime('now'), removed_reason = ? WHERE id = ?").run(cleanReason(req.body?.reason), id);
  const u = getUnit(id, today, soonDays);
  res.json({ unit: u, product: productDetail(u.productId, today, soonDays) });
});

/** Undo a removal. */
units.post("/api/units/:id/restore", (req, res) => {
  const { today, soonDays } = ctx(req);
  const id = idOf(req.params.id);
  const cur = getUnit(id, today, soonDays);
  if (!cur) return res.status(404).json({ error: "pack not found" });
  db.prepare("UPDATE units SET removed_at = NULL, removed_reason = NULL WHERE id = ?").run(id);
  const u = getUnit(id, today, soonDays);
  res.json({ unit: u, product: productDetail(u.productId, today, soonDays) });
});

/** Hard delete (undo of a pack that was just added by mistake). Removed packs are kept as history instead. */
units.delete("/api/units/:id", (req, res) => {
  const { today, soonDays } = ctx(req);
  const id = idOf(req.params.id);
  const cur = getUnit(id, today, soonDays);
  if (!cur) return res.status(404).json({ error: "pack not found" });
  db.prepare("DELETE FROM units WHERE id = ?").run(id);
  res.json({ ok: true, product: productDetail(cur.productId, today, soonDays) });
});

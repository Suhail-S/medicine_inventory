import { Router } from "express";
import { expiringUnits } from "../db.js";
import { dateOrToday } from "../expiry.js";
import { soonDaysOf } from "./util.js";

export const expiring = Router();
expiring.get("/api/expiring", (req, res) => {
  res.json(expiringUnits(dateOrToday(req.query.today), soonDaysOf(req.query.soonDays)));
});

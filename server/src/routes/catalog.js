import { Router } from "express";
import { CATEGORIES, FORMS, REMOVE_REASONS, SUGGESTED_TAGS, PEOPLE } from "../catalog.js";
import { DEFAULT_SOON_DAYS } from "../expiry.js";

export const catalog = Router();
catalog.get("/api/catalog", (_req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.json({ categories: CATEGORIES, forms: FORMS, reasons: REMOVE_REASONS, suggestedTags: SUGGESTED_TAGS, people: PEOPLE, soonDays: DEFAULT_SOON_DAYS });
});

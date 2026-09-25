// Product thumbnails (the front of the box), stored as small JPEGs next to the database.
import fs from "node:fs";
import path from "node:path";
import { db } from "./db.js";

export const IMG_DIR = path.join(path.dirname(process.env.DB_PATH || "/data/medicine.db"), "images");
const MAX_BYTES = 600 * 1024;

export const imagePath = (id) => path.join(IMG_DIR, `${id}.jpg`);

/** Save a data-URL / base64 JPEG or PNG as the product's picture and point image_url at it. */
export function saveImage(productId, dataUrl) {
  const m = String(dataUrl || "").match(/^(?:data:image\/(jpeg|jpg|png);base64,)?([A-Za-z0-9+/=\s]+)$/);
  if (!m) throw Object.assign(new Error("image must be a base64 JPEG or PNG"), { status: 400 });
  const buf = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  if (buf.length < 100 || buf.length > MAX_BYTES) throw Object.assign(new Error(`image must be under ${MAX_BYTES / 1024} KB`), { status: 400 });
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (!jpeg && !png) throw Object.assign(new Error("image must be a JPEG or PNG"), { status: 400 });
  if (process.env.DB_PATH !== ":memory:") {
    fs.mkdirSync(IMG_DIR, { recursive: true });
    fs.writeFileSync(imagePath(productId), buf);
  }
  const url = `/api/products/${productId}/image?v=${Date.now()}`;
  db.prepare("UPDATE products SET image_url = ?, updated_at = datetime('now') WHERE id = ?").run(url, productId);
  return url;
}

export function deleteImage(productId) {
  try {
    fs.rmSync(imagePath(productId), { force: true });
  } catch {
    /* ignore */
  }
}

export const hasImage = (productId) => fs.existsSync(imagePath(productId));

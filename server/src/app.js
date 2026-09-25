import express from "express";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { catalog } from "./routes/catalog.js";
import { scan } from "./routes/scan.js";
import { products } from "./routes/products.js";
import { units } from "./routes/units.js";
import { expiring } from "./routes/expiring.js";
import { identify } from "./routes/identify.js";
import { recoverOnStart } from "./gpu-broker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(__dirname, "..", "public");

export function createApp() {
  recoverOnStart();
  const app = express();
  app.disable("x-powered-by");
  // 1 MB JSON everywhere (a product with its thumbnail is ~100 KB) except the photo upload, which
  // carries its own larger parser.
  const smallJson = express.json({ limit: "1mb" });
  app.use((req, res, next) => (req.path === "/api/identify" ? next() : smallJson(req, res, next)));

  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  // Build version of the client bundled into this image (written by the client build). Phones compare
  // it with the version they are running and reload themselves when it changes.
  const VERSION_FILE = path.join(PUBLIC_DIR, "version.txt");
  const APP_VERSION = fs.existsSync(VERSION_FILE) ? fs.readFileSync(VERSION_FILE, "utf8").trim() : "dev";
  app.get("/api/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ version: APP_VERSION });
  });

  app.use(catalog);
  app.use(scan);
  app.use(products);
  app.use(units);
  app.use(expiring);
  app.use(identify);
  app.use("/api", (_req, res) => res.status(404).json({ error: "not found" }));

  // Built client (client/dist copied to server/public in the Docker image).
  if (fs.existsSync(PUBLIC_DIR)) {
    app.use(
      express.static(PUBLIC_DIR, {
        index: "index.html",
        setHeaders(res, filePath) {
          // hashed bundles never change → cache forever; everything else must be revalidated
          if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          else res.setHeader("Cache-Control", "no-cache");
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(PUBLIC_DIR, "index.html"));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (!err.status || err.status >= 500) console.error(err);
    res.status(err.status || 500).json({ error: err.message || "server error" });
  });
  return app;
}

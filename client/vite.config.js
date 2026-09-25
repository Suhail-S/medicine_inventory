import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

const VERSION = new Date().toISOString().slice(0, 16).replace("T", " ");

/** Stamps the build version into dist/sw.js so every build gets a fresh cache name. */
const stampServiceWorker = () => ({
  name: "stamp-sw",
  closeBundle() {
    const f = path.resolve("dist/sw.js");
    if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, "utf8").replaceAll("__BUILD__", VERSION));
    fs.writeFileSync(path.resolve("dist/version.txt"), VERSION);
  },
});

// `npm run dev` serves HTTPS when the certificates exist, so a phone on the LAN can test the camera
// against the dev server (https://<LAN_IP>:5173).
const key = path.resolve("../tls/server.key");
const crt = path.resolve("../tls/server.crt");
const https = fs.existsSync(key) && fs.existsSync(crt) ? { key: fs.readFileSync(key), cert: fs.readFileSync(crt) } : undefined;

export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    port: 5173,
    host: true,
    https,
    proxy: { "/api": "http://localhost:8080" },
  },
});

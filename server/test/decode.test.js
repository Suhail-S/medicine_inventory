import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeImage } from "../src/decode.js";

test("decodes the pharmacy EAN from a close-up photo", async () => {
  const bytes = fs.readFileSync(new URL("./fixtures/ean-closeup.jpg", import.meta.url));
  const found = await decodeImage(bytes);
  assert.ok(found.some((f) => f.raw === "4100001601179" && f.format === "EAN13"), JSON.stringify(found));
});

test("no barcode → empty list, not an error", async () => {
  // 1x1 white PNG
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
  assert.deepEqual(await decodeImage(png), []);
});

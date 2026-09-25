// Server-side barcode decoding of uploaded photos (zxing-wasm running in Node). The phone also
// decodes before uploading; this is the second chance, and it covers photos picked from the gallery.
import fs from "node:fs";
import { createRequire } from "node:module";
import { readBarcodes, prepareZXingModule } from "zxing-wasm/reader";

const require = createRequire(import.meta.url);
let ready;
const prepare = () => {
  if (!ready) {
    const wasmBinary = fs.readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm"));
    ready = prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
  }
  return ready;
};

const OPTIONS = {
  formats: ["DataMatrix", "QRCode", "EAN-13", "UPC-A", "EAN-8", "Code128"],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  maxNumberOfSymbols: 4,
  textMode: "Plain",
};

const latin1 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
};

/** All barcodes found in an image file (JPEG/PNG bytes) → [{ raw, format, symbology }]. */
export async function decodeImage(bytes) {
  await prepare();
  const res = await readBarcodes(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), OPTIONS);
  return res
    .filter((r) => r.isValid && (r.bytes?.length || r.text))
    .map((r) => ({ raw: r.bytes?.length ? latin1(r.bytes) : r.text, format: r.format, symbology: r.symbologyIdentifier }));
}

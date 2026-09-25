// Barcode decoding of still photos with zxing-wasm (reader build). The .wasm is bundled into /assets by
// Vite, so it is served from this origin and cached by the service worker — no CDN, works offline.
import { readBarcodes, prepareZXingModule } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

let ready;
/** Instantiate the wasm module once (≈1 MB). Safe to call early to warm up. */
export function prepareScanner() {
  if (!ready) {
    ready = prepareZXingModule({
      overrides: { locateFile: (p, prefix) => (p.endsWith(".wasm") ? wasmUrl : prefix + p) },
      fireImmediately: true,
    });
  }
  return ready;
}

const OPTIONS = {
  formats: ["DataMatrix", "QRCode", "EAN-13", "UPC-A", "EAN-8", "Code128"],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  maxNumberOfSymbols: 4,
  textMode: "Plain",
};

/** Bytes → string, one char per byte (keeps the 0x1D group separators intact for the GS1 parser). */
const latin1 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
};

/** Decode every barcode in a still photo (File/Blob). Runs on a ≤2000 px copy for speed. */
export async function decodePhoto(file) {
  try {
    await prepareScanner();
    const blob = await downscale(file, 2000, 0.92);
    const res = await readBarcodes(blob, OPTIONS);
    return res.filter((r) => r.isValid && (r.bytes?.length || r.text)).map((r) => (r.bytes?.length ? latin1(r.bytes) : r.text));
  } catch {
    return [];
  }
}

/** Downscale an image file to a JPEG Blob with the longest side ≤ max. */
export async function downscale(file, max = 1280, quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, "image/jpeg", quality));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const blobToDataUrl = (blob) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });

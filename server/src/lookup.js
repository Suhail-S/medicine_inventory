// Best-effort online product lookup for unknown barcodes. Medicines are rarely in these databases,
// so a miss is normal; the user still names the product by hand. Results (hits and misses) are cached.
import { cacheGet, cacheSet } from "./db.js";

const ENABLED = process.env.LOOKUP_ENABLED !== "0";
const UA = "HomeMedsInventory/1.0 (self-hosted; +https://meds.local)";
const MISS_TTL_MS = 7 * 86400000;
const TIMEOUT = 5000;

const fetchJson = async (url) => {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) return null;
  return res.json();
};

const openFacts = (host, source) => async (code) => {
  const j = await fetchJson(`https://world.${host}/api/v2/product/${code}?fields=product_name,brands,quantity,image_front_small_url`);
  if (!j || j.status !== 1 || !j.product?.product_name) return null;
  return { name: j.product.product_name, brand: j.product.brands || "", quantity: j.product.quantity || "", imageUrl: j.product.image_front_small_url || null, source };
};

const upcitemdb = async (code) => {
  const j = await fetchJson(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`);
  const it = j?.items?.[0];
  if (!it?.title) return null;
  return { name: it.title, brand: it.brand || "", quantity: it.size || "", imageUrl: it.images?.[0] || null, source: "upcitemdb" };
};

const PROVIDERS = [
  openFacts("openfoodfacts.org", "off"),
  openFacts("openproductsfacts.org", "opf"),
  openFacts("openbeautyfacts.org", "obf"),
  upcitemdb,
];

/** Candidate encodings of a GTIN-14 key: the 13- and 12-digit forms first (how the databases store them). */
function candidates(key14) {
  const out = [];
  const d = String(key14).replace(/\D/g, "");
  if (d.length !== 14) return out;
  if (d.startsWith("00")) out.push(d.slice(2));
  if (d.startsWith("0")) out.push(d.slice(1));
  out.push(d);
  return [...new Set(out)];
}

export async function lookupOnline(key14, { force = false } = {}) {
  if (!ENABLED || !key14 || key14.startsWith("raw:")) return null;
  const cached = force ? undefined : cacheGet(key14);
  if (cached !== undefined) {
    if (cached.value) return cached.value;
    if (Date.now() - Date.parse(cached.fetchedAt + "Z") < MISS_TTL_MS) return null;
  }
  const deadline = Date.now() + 12000;
  let found = null;
  outer: for (const provider of PROVIDERS) {
    for (const code of candidates(key14)) {
      if (Date.now() > deadline) break outer;
      try {
        found = await provider(code);
      } catch {
        found = null;
      }
      if (found) break outer;
    }
  }
  cacheSet(key14, found);
  return found;
}

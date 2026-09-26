// Reads photos of a medicine box with a local vision model served by Ollama and returns the fields
// of the product form plus what is printed near the barcode (expiry, lot, GTIN). Nothing leaves the house.
import { CATEGORIES, FORMS, SUGGESTED_TAGS, cleanCategory, cleanForm, cleanTags, cleanText } from "./catalog.js";
import { parsePrintedDate } from "./dates.js";

const OLLAMA = (process.env.OLLAMA_URL || "").replace(/\/$/, "");
export const MODEL = process.env.VISION_MODEL || "qwen3-vl:4b-instruct";
export const enabled = () => !!OLLAMA;

const PROMPT = (hints, n) =>
  `${n > 1 ? `These ${n} photos show the same` : "This photo shows a"} medicine or pharmacy product package from a home medicine cabinet. The text can be in any language (English, Arabic, German, French, Italian, Turkish, Urdu, Hindi, Chinese…); read it in its own language and answer in English.
${n > 1 ? "Typically: the front of the box, the back, a close-up of the expiry date, and close-ups of the barcode(s) — one from the manufacturer and sometimes a pharmacy sticker." : ""}
Read the packaging carefully and answer with ONE JSON object only, no other text, with exactly these keys:
{"name": "", "generic": "", "brand": "", "strength": "", "form": "", "category": "", "tags": [], "notes": "", "expiry": "", "lot": "", "gtin": "", "confidence": 0, "evidence": {}, "guessed": []}
Rules:
- name: the trade name as printed plus the product line / variant on the front (e.g. "Tonimer Lab Single-Dose", "Panadol Extra", "Otrivin Baby"); if the name is only printed in a non-Latin script (Arabic, Cyrillic, Chinese…), transliterate it to Latin letters and add the original in brackets; no strength.
- generic: what the product actually is — active ingredient(s) or generic description, ALWAYS in English using the international drug name (e.g. "Diclofenaco de potássio" → "Diclofenac potassium", "Paracetamol", "Ibuprofène" → "Ibuprofen", "Isotonic sterile sea water", "ماء البحر" → "Sea water"). "" if not printed.
- brand: manufacturer or brand owner, or "". A pharmacy price sticker (e.g. "COMMUNITY PHARMACY MERALYS HA 0.1% 10ML") names the pharmacy first, then an abbreviated product name: use it as a hint for name/strength, never as the brand.
- strength: dose strength and pack size / count, in English units and words, e.g. "500 mg, 20 tablets", "0.1% 10 ml", "12 vials x 5 ml"; translate the packaging words ("20 cápsulas moles" → "25 mg, 20 soft capsules", "Comprimés" → "tablets", "Beutel" → "sachets").
- form: one of ${FORMS.map((f) => f.key).join(", ")}. Gel, ointment, balm, lotion = cream; nasal spray = spray; eye/ear/nose drops = drops; single-dose vials or ampoules of saline / sea water / medication for a nebulizer or aerosol = nebulizer; other single-dose vials = vial; metered-dose or dry-powder inhaler = inhaler; sachets = powder; melt / orally disintegrating tablets = lozenge; suppositories and pessaries = suppository.
- category: one of ${CATEGORIES.map((c) => `${c.key} (${c.label})`).join(", ")}. Pick the main use; "child" only when the product exists specifically for babies/children.
- tags: 2-6 lower-case purposes a family would search for, e.g. ${SUGGESTED_TAGS.slice(0, 12).join(", ")}; add "kids" or "babies" when the pack says it is for children; add "nebulizer" when it is used in one.
- notes: one short line in English on what it is for (and dose if printed), whatever language the box uses. "" if unsure.
- expiry: the printed expiry date exactly as printed (e.g. "08 2028", "31/08/2028"), "" if not visible.
- lot: the printed lot/batch number, "" if not visible. gtin: digits printed next to "GTIN" or under the barcode, "" if not visible.
- confidence: 0-1, how sure you are about the name.
- Language rule: every value must be in English (generic, strength, notes, tags), except "name", which stays as printed. Keep the original-language wording only inside "evidence".
- evidence: for each of name, generic, brand, strength, form, category, expiry, lot: the exact words printed on the packaging that support your answer (short quote). Omit a key when nothing printed supports it.
- guessed: list the keys (from the same set) that you inferred rather than read from the packaging.
Only report what is printed or clearly implied; never invent.
${hints?.gtin ? `The barcode decoded from the pack is GTIN ${hints.gtin}.` : ""}
${hints?.name ? `A database suggests the name "${hints.name}"; correct it if the packaging says otherwise.` : ""}`;

async function ollama(path, body, { stream = false, onChunk } = {}) {
  const res = await fetch(`${OLLAMA}${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify({ ...body, stream }) : undefined,
    signal: AbortSignal.timeout(stream ? 3600000 : 600000),
  });
  if (!res.ok) throw new Error(`ollama ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  if (!stream) return res.json();
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let last = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        last = JSON.parse(line);
        onChunk?.(last);
      } catch {
        /* ignore */
      }
    }
  }
  return last;
}

export async function ping() {
  try {
    const j = await ollama("/api/tags");
    return { ok: true, models: (j.models || []).map((m) => m.name) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** Download the model if it is not there yet. onProgress({ pct, status }). */
export async function ensureModel(onProgress = () => {}) {
  const tags = await ollama("/api/tags");
  const have = (tags.models || []).some((m) => m.name === MODEL || m.name === `${MODEL}:latest`);
  if (have) return false;
  console.log(`vision: pulling ${MODEL} (first use)`);
  await ollama("/api/pull", { model: MODEL }, {
    stream: true,
    onChunk: (c) => {
      if (c.error) throw new Error(c.error);
      const pct = c.total ? Math.round((100 * (c.completed || 0)) / c.total) : null;
      onProgress({ pct, status: c.status });
    },
  });
  return true;
}

/** First JSON object in a text (models sometimes wrap it in prose or a code fence). */
export function extractJson(text) {
  const s = String(text || "");
  const start = s.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(s.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}


/**
 * Packaging words the small model tends to leave untranslated (Portuguese, Spanish, Italian, French,
 * German, Dutch, Turkish). Applied after the model answers so "10 mg, 7 comprimidos" always becomes
 * "10 mg, 7 tablets" no matter how well the prompt was followed. Longest phrases first.
 */
const PACK_WORDS = [
  // multi-word first
  ["comprimidos revestidos por película", "film-coated tablets"], ["comprimidos revestidos", "coated tablets"],
  ["comprimidos recubiertos con película", "film-coated tablets"], ["comprimidos recubiertos", "coated tablets"],
  ["compresse rivestite con film", "film-coated tablets"], ["compresse rivestite", "coated tablets"],
  ["comprimés pelliculés", "film-coated tablets"], ["comprimés enrobés", "coated tablets"],
  ["filmtabletten", "film-coated tablets"], ["filmomhulde tabletten", "film-coated tablets"],
  ["comprimidos efervescentes", "effervescent tablets"], ["comprimés effervescents", "effervescent tablets"], ["brausetabletten", "effervescent tablets"],
  ["cápsulas moles", "soft capsules"], ["cápsulas blandas", "soft capsules"], ["capsule molli", "soft capsules"], ["capsules molles", "soft capsules"], ["weichkapseln", "soft capsules"],
  ["cápsulas duras", "hard capsules"], ["capsule rigide", "hard capsules"], ["gélules", "capsules"], ["hartkapseln", "hard capsules"],
  ["solução oral", "oral solution"], ["solución oral", "oral solution"], ["soluzione orale", "oral solution"], ["solution buvable", "oral solution"],
  ["suspensão oral", "oral suspension"], ["suspensión oral", "oral suspension"], ["sospensione orale", "oral suspension"], ["suspension buvable", "oral suspension"],
  ["gotas orais", "oral drops"], ["gotas orales", "oral drops"], ["gocce orali", "oral drops"], ["gouttes buvables", "oral drops"],
  ["colírio", "eye drops"], ["colirio", "eye drops"], ["collirio", "eye drops"], ["collyre", "eye drops"], ["augentropfen", "eye drops"],
  ["pó para solução oral", "powder for oral solution"], ["polvo para solución oral", "powder for oral solution"],
  ["via oral", "oral use"], ["vía oral", "oral use"], ["uso orale", "oral use"], ["voie orale", "oral use"], ["zum einnehmen", "oral use"],
  ["uso externo", "external use"], ["uso tópico", "topical use"], ["usage externe", "external use"],
  ["não sujeito a receita médica", "over the counter"], ["sin receta", "over the counter"], ["sans ordonnance", "over the counter"],
  ["produtos farmacêuticos", "pharmaceuticals"], ["productos farmacéuticos", "pharmaceuticals"],
  // single words
  ["comprimidos", "tablets"], ["comprimido", "tablet"], ["compresse", "tablets"], ["compressa", "tablet"], ["comprimés", "tablets"], ["comprimé", "tablet"],
  ["tabletten", "tablets"], ["tablette", "tablet"], ["tabletas", "tablets"], ["tableta", "tablet"], ["tabletki", "tablets"],
  ["cápsulas", "capsules"], ["cápsula", "capsule"], ["capsula", "capsule"], ["kapseln", "capsules"], ["kapsül", "capsules"],
  ["suppos.", "suppositories"], ["supp.", "suppositories"], ["supositórios", "suppositories"], ["supositório", "suppository"], ["supositorios", "suppositories"], ["supposte", "suppositories"], ["suppositoires", "suppositories"], ["zäpfchen", "suppositories"],
  ["saquetas", "sachets"], ["saqueta", "sachet"], ["sobres", "sachets"], ["sobre", "sachet"], ["bustine", "sachets"], ["bustina", "sachet"], ["beutel", "sachets"],
  ["ampolas", "ampoules"], ["ampola", "ampoule"], ["ampollas", "ampoules"], ["fiale", "ampoules"], ["fiala", "ampoule"], ["ampullen", "ampoules"],
  ["frascos", "bottles"], ["frasco", "bottle"], ["flacone", "bottle"], ["flacon", "bottle"], ["flasche", "bottle"],
  ["gotas", "drops"], ["gocce", "drops"], ["gouttes", "drops"], ["tropfen", "drops"],
  ["xarope", "syrup"], ["jarabe", "syrup"], ["sciroppo", "syrup"], ["sirop", "syrup"], ["saft", "syrup"],
  ["pomada", "ointment"], ["unguento", "ointment"], ["pommade", "ointment"], ["salbe", "ointment"],
  ["creme", "cream"], ["crema", "cream"], ["crème", "cream"],
  ["pastilhas", "lozenges"], ["pastillas", "lozenges"], ["pastiglie", "lozenges"], ["pastilles", "lozenges"], ["lutschtabletten", "lozenges"],
  ["adesivos", "patches"], ["parches", "patches"], ["cerotti", "patches"], ["pflaster", "patches"],
  ["dose única", "single dose"], ["monodose", "single dose"], ["unidose", "single dose"], ["unidades", "units"], ["unità", "units"], ["stück", "pieces"],
  ["adultos", "adults"], ["adulti", "adults"], ["adultes", "adults"], ["erwachsene", "adults"],
  ["crianças", "children"], ["niños", "children"], ["bambini", "children"], ["enfants", "children"], ["kinder", "children"],
  ["moles", "soft"], ["blandas", "soft"], ["molli", "soft"], ["molles", "soft"],
  // Arabic (the article ال / وال / بال / لل is stripped by the matcher; counted nouns map to the plural)
  ["أقراص مغلفة", "coated tablets"], ["أقراص فوارة", "effervescent tablets"], ["أقراص للمضغ", "chewable tablets"], ["أقراص مضغ", "chewable tablets"],
  ["كبسولات جيلاتينية رخوة", "soft capsules"], ["كبسولات رخوة", "soft capsules"], ["كبسولات لينة", "soft capsules"],
  ["محلول فموي", "oral solution"], ["معلق فموي", "oral suspension"], ["معلق للشرب", "oral suspension"], ["نقط فموية", "oral drops"], ["نقط للعين", "eye drops"], ["قطرة للعين", "eye drops"], ["قطرة عين", "eye drops"], ["قطرة للأنف", "nasal drops"], ["بخاخ للأنف", "nasal spray"], ["بخاخ أنفي", "nasal spray"],
  ["عن طريق الفم", "oral use"], ["للاستعمال الخارجي", "external use"], ["استعمال خارجي", "external use"], ["جرعة واحدة", "single dose"],
  ["أقراص", "tablets"], ["اقراص", "tablets"], ["قرص", "tablets"], ["حبات", "tablets"], ["حبة", "tablets"],
  ["كبسولات", "capsules"], ["كبسولة", "capsules"], ["كبسول", "capsules"],
  ["تحاميل", "suppositories"], ["تحميلة", "suppositories"], ["لبوس", "suppositories"],
  ["أكياس", "sachets"], ["اكياس", "sachets"], ["كيس", "sachets"], ["أمبولات", "ampoules"], ["امبولات", "ampoules"], ["أمبولة", "ampoules"], ["فيال", "vials"],
  ["شراب", "syrup"], ["مرهم", "ointment"], ["كريم", "cream"], ["جل", "gel"], ["بخاخ", "spray"], ["قطرة", "drops"], ["نقط", "drops"], ["محلول", "solution"], ["معلق", "suspension"], ["لصقات", "patches"], ["لاصقات", "patches"],
  ["زجاجة", "bottle"], ["قارورة", "bottle"], ["عبوة", "pack"], ["أنبوب", "tube"],
  ["ملغم", "mg"], ["ملجم", "mg"], ["مجم", "mg"], ["ملغ", "mg"], ["ميكروغرام", "mcg"], ["مكغ", "mcg"], ["غرام", "g"], ["جرام", "g"], ["مل", "ml"], ["لتر", "l"],
  ["للأطفال", "for children"], ["للاطفال", "for children"], ["أطفال", "children"], ["اطفال", "children"], ["للكبار", "for adults"], ["للبالغين", "for adults"], ["بالغين", "adults"], ["للرضع", "for infants"], ["رضع", "infants"],
];

const ARABIC_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

/** Replace foreign packaging words with English, keeping everything else untouched. */
export function englishise(text) {
  let s = String(text || "").replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGITS[d]).replace(/[،٫]/g, (c) => (c === "،" ? "," : "."));
  if (!s) return s;
  for (const [from, to] of PACK_WORDS) {
    const arabic = /[\u0600-\u06FF]/.test(from);
    const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Arabic glues the article onto every word (الأقراص المغلفة), so allow it before each one.
    const body = arabic ? from.split(" ").map((w) => `(?:ال|وال|بال|لل|و)?${esc(w)}`).join("\\s+") : esc(from);
    const re = new RegExp(`(^|[^\\p{L}])${body}(?=$|[^\\p{L}])`, "giu");
    s = s.replace(re, (m, pre, offset) => {
      const word = m.slice(pre.length);
      const cased = word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to;
      return pre + cased;
    });
  }
  return s;
}

/** Normalise the model's JSON into product-form fields + printed pack data. */
export function cleanResult(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const exp = parsePrintedDate(r.expiry);
  const evidence = {};
  if (r.evidence && typeof r.evidence === "object") {
    for (const k of ["name", "generic", "brand", "strength", "form", "category", "expiry", "lot"]) {
      const q = cleanText(r.evidence[k], 160);
      if (q) evidence[k] = q;
    }
  }
  const guessed = cleanTags(r.guessed).filter((k) => ["name", "generic", "brand", "strength", "form", "category", "expiry", "lot", "tags", "notes"].includes(k));
  return {
    name: cleanText(r.name, 120),
    generic: englishise(cleanText(r.generic, 120)),
    brand: englishise(cleanText(r.brand, 80)),
    strength: englishise(cleanText(r.strength, 60)),
    form: cleanForm(r.form),
    category: cleanCategory(r.category),
    tags: cleanTags(r.tags),
    notes: englishise(cleanText([r.notes, r.active_ingredient && `Active ingredient: ${cleanText(r.active_ingredient, 80)}`].filter(Boolean).join(" "), 300)),
    expiry: exp?.iso ?? null,
    expiryPrecision: exp?.precision ?? null,
    expiryPrinted: cleanText(r.expiry, 30) || null,
    lot: cleanText(r.lot, 40) || null,
    gtin: String(r.gtin ?? "").replace(/\D/g, "").slice(0, 14) || null,
    confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)),
    evidence,
    guessed,
  };
}

/** Deterministic cross-checks a person would do: sticker text vs name, printed GTIN vs decoded codes. */
export function crossCheck(result, decodedCodes = []) {
  const checks = [];
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nameWords = norm(result.name).split(" ").filter((w) => w.length > 2);
  const sticker = norm(result.evidence?.name);
  if (nameWords.length && sticker) {
    const hit = nameWords.filter((w) => sticker.includes(w)).length / nameWords.length;
    checks.push({ key: "name", ok: hit >= 0.5, text: hit >= 0.5 ? "name matches the printed text" : "name does not match what was quoted from the box" });
  }
  if (result.gtin) {
    const seen = decodedCodes.some((c) => c.replace(/\D/g, "").endsWith(result.gtin.replace(/^0+/, "")));
    checks.push({ key: "gtin", ok: seen, text: seen ? "printed GTIN matches a decoded barcode" : "printed GTIN was not among the decoded barcodes" });
  }
  return checks;
}

/** Identify a product from 1-3 JPEG/PNG photos (base64, no data: prefix). */
export async function identify(images, hints = {}) {
  const list = Array.isArray(images) ? images : [images];
  const res = await ollama("/api/chat", {
    model: MODEL,
    messages: [{ role: "user", content: PROMPT(hints, list.length), images: list }],
    // No grammar-constrained `format`: with Qwen3's hidden reasoning it produced empty output;
    // the prompt asks for JSON and extractJson() digs it out of whatever comes back.
    think: false,
    options: { temperature: 0, num_predict: 2500, num_ctx: 12288 }, // three 1280 px photos ≈ 3-5k tokens
    keep_alive: process.env.OLLAMA_KEEP_ALIVE ?? 0, // unload right away: the card goes back to mining
  });
  const parsed = extractJson(res.message?.content) || extractJson(res.message?.thinking);
  if (!parsed) throw new Error("model returned no usable JSON");
  return { ...cleanResult(parsed), model: MODEL, durationMs: Math.round((res.total_duration || 0) / 1e6) };
}

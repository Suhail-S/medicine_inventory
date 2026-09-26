// Fixed vocabularies shared by server and client (the client fetches them from /api/catalog).

export const CATEGORIES = [
  { key: "pain", label: "Pain relief", emoji: "💊" },
  { key: "fever", label: "Fever", emoji: "🌡️" },
  { key: "cold-flu", label: "Cold & flu", emoji: "🤧" },
  { key: "cough", label: "Cough & throat", emoji: "😮‍💨" },
  { key: "allergy", label: "Allergy", emoji: "🌼" },
  { key: "nose", label: "Nose & sinus", emoji: "👃" },
  { key: "eye", label: "Eyes", emoji: "👁️" },
  { key: "ear", label: "Ears", emoji: "👂" },
  { key: "mouth", label: "Mouth & teeth", emoji: "🦷" },
  { key: "respiratory", label: "Asthma & breathing", emoji: "🫁" },
  { key: "stomach", label: "Stomach & digestion", emoji: "🫃" },
  { key: "nausea", label: "Nausea & travel", emoji: "🤢" },
  { key: "bowel", label: "Diarrhea & constipation", emoji: "🚽" },
  { key: "antibiotic", label: "Antibiotic", emoji: "🦠" },
  { key: "antifungal", label: "Antifungal & antiviral", emoji: "🍄" },
  { key: "vitamin", label: "Vitamins & supplements", emoji: "🍊" },
  { key: "first-aid", label: "First aid & wounds", emoji: "🩹" },
  { key: "skin", label: "Skin", emoji: "🧴" },
  { key: "muscle", label: "Muscle & joints", emoji: "💪" },
  { key: "heart", label: "Heart & blood pressure", emoji: "❤️" },
  { key: "diabetes", label: "Diabetes", emoji: "🩸" },
  { key: "womens", label: "Women's health", emoji: "🌸" },
  { key: "sleep", label: "Sleep & calm", emoji: "😴" },
  { key: "chronic", label: "Prescription / chronic", emoji: "📋" },
  { key: "child", label: "Baby & child", emoji: "🧸" },
  { key: "hygiene", label: "Hygiene & disinfectant", emoji: "🧼" },
  { key: "device", label: "Devices & supplies", emoji: "🩺" },
  { key: "other", label: "Other", emoji: "📦" },
];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

export const FORMS = [
  { key: "tablet", label: "Tablets", emoji: "💊" },
  { key: "capsule", label: "Capsules", emoji: "💊" },
  { key: "effervescent", label: "Effervescent tablets", emoji: "🫧" },
  { key: "lozenge", label: "Lozenges / chewables", emoji: "🍬" },
  { key: "syrup", label: "Syrup / liquid", emoji: "🧪" },
  { key: "drops", label: "Drops", emoji: "💧" },
  { key: "spray", label: "Spray", emoji: "🌬️" },
  { key: "inhaler", label: "Inhaler", emoji: "🫁" },
  { key: "nebulizer", label: "Nebulizer / aerosol vials", emoji: "💨" },
  { key: "vial", label: "Single-dose vials / ampoules", emoji: "🧫" },
  { key: "cream", label: "Cream / gel / ointment", emoji: "🧴" },
  { key: "patch", label: "Patch / plaster", emoji: "🩹" },
  { key: "suppository", label: "Suppository", emoji: "🔸" },
  { key: "powder", label: "Powder / sachets", emoji: "🥄" },
  { key: "injection", label: "Injection / pen", emoji: "💉" },
  { key: "mouthwash", label: "Mouthwash / gargle", emoji: "🪥" },
  { key: "wash", label: "Wash / solution", emoji: "🫗" },
  { key: "device", label: "Device / supplies", emoji: "🩺" },
  { key: "other", label: "Other", emoji: "📦" },
];
export const FORM_KEYS = FORMS.map((f) => f.key);

export const REMOVE_REASONS = [
  { key: "used", label: "Used up" },
  { key: "finished", label: "Finished / gave away" },
  { key: "expired", label: "Expired — thrown out" },
  { key: "lost", label: "Lost" },
  { key: "other", label: "Other" },
];
export const REASON_KEYS = REMOVE_REASONS.map((r) => r.key);

// People in the house a medicine can be "for". Alphabetical; "Other…" and "nobody in particular" are added by the form.
export const PEOPLE = (process.env.PEOPLE || "Me,Partner,Child")
  .split(",").map((s) => s.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b));

export const SUGGESTED_TAGS = [
  "headache", "fever", "pain", "cough", "sore throat", "runny nose", "blocked nose", "allergy", "itching",
  "stomach ache", "nausea", "diarrhea", "constipation", "heartburn", "wound", "burn", "rash", "eye", "ear",
  "nebulizer", "sleep", "vitamin", "kids", "babies", "adults", "prescription",
];

// Words the model (or a person) may use instead of our keys. Matched on the lower-cased value.
const FORM_SYNONYMS = {
  cream: ["gel", "ointment", "balm", "lotion", "emulgel", "salve", "paste", "topical"],
  tablet: ["tablets", "pill", "pills", "caplet", "caplets", "film-coated tablet", "chewable"],
  capsule: ["capsules", "caps", "softgel", "soft gel", "softgels", "soft capsule"],
  effervescent: ["effervescent tablet", "fizzy", "dissolvable tablet"],
  lozenge: ["lozenges", "pastille", "orally disintegrating", "melt", "oral lyophilisate", "chewables"],
  syrup: ["liquid", "suspension", "solution", "elixir", "oral solution", "oral suspension", "drink"],
  drops: ["drop", "eye drops", "ear drops", "nasal drops", "oral drops"],
  spray: ["nasal spray", "throat spray", "aerosol spray"],
  inhaler: ["puffer", "mdi", "dry powder inhaler"],
  nebulizer: ["nebuliser", "nebulizer solution", "aerosol", "nebules", "respules"],
  vial: ["ampoule", "ampoules", "vials", "single-dose", "monodose", "unidose"],
  patch: ["plaster", "plasters", "patches", "transdermal"],
  suppository: ["suppositories", "pessary", "pessaries", "vaginal"],
  powder: ["sachet", "sachets", "granules", "powder for solution"],
  injection: ["pen", "syringe", "prefilled syringe", "injectable"],
  mouthwash: ["gargle", "mouth wash", "oral rinse"],
  wash: ["shampoo", "soap", "cleanser", "antiseptic solution", "disinfectant"],
  device: ["thermometer", "test", "kit", "bandage", "dressing", "mask", "supplies"],
};
const CATEGORY_SYNONYMS = {
  pain: ["painkiller", "analgesic", "pain relief", "anti-inflammatory", "nsaid", "headache", "migraine"],
  fever: ["antipyretic", "temperature"],
  "cold-flu": ["cold", "flu", "cold and flu", "decongestant", "sinus"],
  cough: ["throat", "sore throat", "expectorant", "cough syrup", "lozenge"],
  allergy: ["antihistamine", "hay fever", "allergies"],
  nose: ["nasal", "sinus rinse", "rhinitis", "eye-ear-nose", "ear-nose-throat", "ent"],
  eye: ["eye", "eyes", "ophthalmic", "eye drops", "conjunctivitis"],
  ear: ["ears", "otic", "earwax"],
  mouth: ["dental", "teeth", "gum", "oral care", "mouth ulcer", "teething"],
  respiratory: ["asthma", "breathing", "inhaler", "bronchodilator", "copd"],
  stomach: ["digestion", "digestive", "gastro", "gastric", "antacid", "heartburn", "reflux", "indigestion", "bloating", "ibs", "probiotic", "antispasmodic"],
  nausea: ["vomiting", "motion sickness", "travel sickness", "antiemetic", "vertigo"],
  bowel: ["diarrhea", "diarrhoea", "constipation", "laxative", "fiber", "fibre"],
  antibiotic: ["antibiotics", "antibacterial"],
  antifungal: ["antiviral", "fungal", "thrush", "yeast"],
  vitamin: ["vitamins", "supplement", "supplements", "mineral", "minerals", "multivitamin", "nutrition", "omega", "probiotics"],
  "first-aid": ["wound", "wounds", "burn", "burns", "antiseptic", "cut", "bandage"],
  skin: ["dermatology", "eczema", "rash", "acne", "moisturiser", "moisturizer", "insect bite", "itch"],
  muscle: ["joint", "joints", "muscles", "musculoskeletal", "sprain", "back pain", "arthritis", "rheumatic"],
  heart: ["blood pressure", "hypertension", "cholesterol", "cardiac", "cardiovascular"],
  diabetes: ["diabetic", "insulin", "blood sugar", "glucose"],
  womens: ["women", "women's", "gynaecology", "gynecology", "menstrual", "period", "pregnancy", "contraceptive", "vaginal"],
  sleep: ["insomnia", "calm", "anxiety", "stress", "melatonin", "sedative"],
  chronic: ["prescription", "neurology", "neurological", "thyroid", "epilepsy", "long-term"],
  child: ["children", "baby", "babies", "kids", "infant", "paediatric", "pediatric"],
  hygiene: ["disinfectant", "sanitiser", "sanitizer", "hand wash", "cleaning"],
  device: ["devices", "equipment", "thermometer", "test kit", "supplies"],
};
function pickWithSynonyms(keys, synonyms, v, fallback) {
  const raw = String(v ?? "").trim();
  if (!raw) return fallback;
  if (keys.includes(raw)) return raw;
  const low = raw.toLowerCase();
  const byLabel = keys.find((k) => k.toLowerCase() === low);
  if (byLabel) return byLabel;
  // longest matching synonym wins ("soft gel capsules" → capsule, not cream)
  let best = null;
  for (const [key, words] of Object.entries(synonyms))
    for (const w of words) if ((low === w || low.includes(w)) && (!best || w.length > best.len)) best = { key, len: w.length };
  return best ? best.key : fallback;
}
const pick = (keys, v, fallback) => (keys.includes(String(v ?? "").trim()) ? String(v).trim() : fallback);
export const cleanCategory = (c) => pickWithSynonyms(CATEGORY_KEYS, CATEGORY_SYNONYMS, c, "other");
export const cleanForm = (f) => pickWithSynonyms(FORM_KEYS, FORM_SYNONYMS, f, "other");
export const cleanReason = (r) => pick(REASON_KEYS, r, "other");

/** Tags: array or comma-separated string → deduplicated, lower-case, ≤30 chars each, ≤20 tags. */
export function cleanTags(input) {
  const list = Array.isArray(input) ? input : String(input ?? "").split(",");
  const out = [];
  for (const t of list) {
    const v = String(t ?? "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= 20) break;
  }
  return out;
}
export const cleanText = (v, max = 200) => String(v ?? "").trim().slice(0, max);

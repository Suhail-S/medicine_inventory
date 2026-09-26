import test from "node:test";
import assert from "node:assert/strict";
import { withExclusion, withoutExclusion, parseConfig, parseSmi } from "../src/gpu-broker.js";
import { cleanResult, extractJson, crossCheck } from "../src/vision.js";
import { consistentCodes } from "../src/routes/identify.js";
import { cleanForm, cleanCategory } from "../src/catalog.js";

const CFG = '\uFEFF{\n  "DeviceName": "NVIDIA",\n  "ExcludeDeviceName": "",\n  "Interval": 60\n}\n';

test("exclusion is added once and removed cleanly, BOM and other keys kept", () => {
  const a = withExclusion(CFG, "GPU#02");
  assert.equal(a.changed, true);
  assert.ok(a.text.startsWith("\uFEFF"));
  const j = parseConfig(a.text).json;
  assert.equal(j.ExcludeDeviceName, "GPU#02");
  assert.equal(j.Interval, 60);
  assert.equal(j.DeviceName, "NVIDIA");
  const b = withExclusion(a.text, "GPU#02");
  assert.equal(b.changed, false);
  const c = withoutExclusion(a.text, "GPU#02");
  assert.equal(c.changed, true);
  assert.equal(parseConfig(c.text).json.ExcludeDeviceName, "");
  assert.equal(withoutExclusion(CFG, "GPU#02").changed, false);
});

test("existing exclusions are preserved", () => {
  const cfg = '{"ExcludeDeviceName": "GPU#01, CPU"}';
  const a = withExclusion(cfg, "GPU#02");
  assert.equal(parseConfig(a.text).json.ExcludeDeviceName, "GPU#01,CPU,GPU#02");
  const b = withoutExclusion(a.text, "GPU#02");
  assert.equal(parseConfig(b.text).json.ExcludeDeviceName, "GPU#01,CPU");
});

test("nvidia-smi parsing", () => {
  assert.deepEqual(parseSmi("2396, 100\n"), { usedMiB: 2396, util: 100 });
  assert.deepEqual(parseSmi("5, 0"), { usedMiB: 5, util: 0 });
  assert.equal(parseSmi("No devices were found"), null);
});

test("vision result cleaning", () => {
  const r = cleanResult({ name: " Meralys HA ", brand: "JGL", strength: "0.1% 10 ml", form: "spray", category: "eye-ear-nose", tags: ["Blocked Nose", "blocked nose", "dry nose"], notes: "Nasal spray", active_ingredient: "sodium hyaluronate", confidence: 1.4 });
  assert.equal(r.name, "Meralys HA");
  assert.equal(r.form, "spray");
  assert.deepEqual(r.tags, ["blocked nose", "dry nose"]);
  assert.equal(r.confidence, 1);
  assert.match(r.notes, /Active ingredient: sodium hyaluronate/);
  const e = cleanResult({ name: "X", expiry: "EXP 08 2028", lot: " 336552 ", gtin: "GTIN: 03856013236649" });
  assert.equal(e.expiry, "2028-08-31");
  assert.equal(e.expiryPrecision, "month");
  assert.equal(e.lot, "336552");
  assert.equal(e.gtin, "03856013236649");
  const bad = cleanResult({ form: "brick", category: "nope" });
  assert.equal(bad.form, "other");
  assert.equal(bad.category, "other");
  assert.equal(bad.name, "");
});

test("extractJson finds the object inside prose or fences", () => {
  assert.deepEqual(extractJson('Sure! ```json\n{"name":"A {b}","tags":["x"]}\n``` done'), { name: "A {b}", tags: ["x"] });
  assert.deepEqual(extractJson('{"a":"quote \\" inside","n":1}'), { a: 'quote " inside', n: 1 });
  assert.equal(extractJson("no json here"), null);
  assert.equal(extractJson('{"broken": '), null);
});

test("evidence, guessed and cross-checks", () => {
  const r = cleanResult({ name: "Tonimer Lab Single-Dose", generic: "Isotonic sterile sea water", form: "nebulizer", gtin: "8050444854099", evidence: { name: "TONIMER lab: SINGLE-DOSE", form: "" }, guessed: ["form", "bogus"] });
  assert.equal(r.generic, "Isotonic sterile sea water");
  assert.equal(r.form, "nebulizer");
  assert.deepEqual(r.evidence, { name: "TONIMER lab: SINGLE-DOSE" });
  assert.deepEqual(r.guessed, ["form"]);
  const checks = crossCheck(r, ["8050444854099", "4100001450814"]);
  assert.ok(checks.find((c) => c.key === "name").ok);
  assert.ok(checks.find((c) => c.key === "gtin").ok);
  assert.equal(crossCheck({ ...r, gtin: "1234567890123" }, ["8050444854099"]).find((c) => c.key === "gtin").ok, false);
});

test("codes from a neighbouring pack are dropped when the print says otherwise", () => {
  const diclo = { key14: "06291107932644", display: "06291107932644", isGs1: true, lot: "MC7977", expiry: "2025-02-28" };
  const zofran = { key14: "06291107936833", display: "06291107936833", isGs1: true, lot: "B00123I", expiry: "2026-08-31" };
  const sticker = { key14: "04100001601179", display: "4100001601179", isGs1: false };
  let r = consistentCodes([zofran, diclo, sticker], { gtin: "06291107932644", lot: "MC7977" });
  assert.deepEqual(r.keep.map((c) => c.display), ["06291107932644", "4100001601179"]);
  assert.deepEqual(r.dropped.map((c) => c.display), ["06291107936833"]);
  // lot alone is enough to match (printed GTIN misread)
  r = consistentCodes([zofran, diclo], { gtin: "00000000000000", lot: "mc7977" });
  assert.deepEqual(r.keep.map((c) => c.display), ["06291107932644"]);
  // nothing printed → keep all; nothing matches at all → keep all rather than nothing
  assert.equal(consistentCodes([zofran, diclo], {}).keep.length, 2);
  assert.equal(consistentCodes([zofran, diclo], { gtin: "01234567890128", lot: "X" }).keep.length, 2);
});

test("form and category synonyms map to our keys", () => {
  assert.equal(cleanForm("gel"), "cream");
  assert.equal(cleanForm("Ointment"), "cream");
  assert.equal(cleanForm("soft gel capsules"), "capsule");
  assert.equal(cleanForm("oral lyophilisate"), "lozenge");
  assert.equal(cleanForm("Cream / gel / ointment"), "cream"); // even the label maps
  assert.equal(cleanForm("tablet"), "tablet");
  assert.equal(cleanForm("gibberish"), "other");
  assert.equal(cleanCategory("Antihistamine"), "allergy");
  assert.equal(cleanCategory("musculoskeletal"), "muscle");
  assert.equal(cleanCategory("probiotic"), "stomach");
  assert.equal(cleanCategory("sore throat"), "cough");
  assert.equal(cleanCategory("women's health"), "womens");
  assert.equal(cleanCategory("eye-ear-nose"), "nose"); // the old combined key maps to nose
  assert.equal(cleanCategory("zzz"), "other");
});

test("englishise translates packaging words the model left in the box language", async () => {
  const { englishise, cleanResult } = await import("../src/vision.js");
  assert.equal(englishise("10 mg, 7 comprimidos"), "10 mg, 7 tablets");
  assert.equal(englishise("25 mg, 20 cápsulas moles"), "25 mg, 20 soft capsules");
  assert.equal(englishise("Comprimidos revestidos por película"), "Film-coated tablets");
  assert.equal(englishise("UCB Pharma (Produtos Farmacêuticos)"), "UCB Pharma (Pharmaceuticals)");
  assert.equal(englishise("500 mg, 20 tablets"), "500 mg, 20 tablets");
  assert.equal(englishise("1 capsule"), "1 capsule");
  const r = cleanResult({ name: "Zyrtec 10 mg", generic: "Dicloridrato de cetirizina", strength: "10 mg, 7 comprimidos", brand: "UCB", notes: "Via oral" });
  assert.equal(r.strength, "10 mg, 7 tablets");
  assert.equal(r.notes, "Oral use");
  assert.equal(r.name, "Zyrtec 10 mg");
});

test("englishise handles Arabic packaging words, articles and digits", async () => {
  const { englishise } = await import("../src/vision.js");
  assert.equal(englishise("٥٠٠ ملغم، ٢٠ قرص"), "500 mg, 20 tablets");
  assert.equal(englishise("١٠ كبسولات جيلاتينية رخوة"), "10 soft capsules");
  assert.equal(englishise("شراب للأطفال ١٢٠ مل"), "syrup for children 120 ml");
  assert.equal(englishise("الأقراص المغلفة"), "coated tablets");
  assert.equal(englishise("قطرة للعين 5 مل"), "eye drops 5 ml");
});

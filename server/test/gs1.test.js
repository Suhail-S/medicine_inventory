import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGtin, parseGs1, gs1Date, classifyScan, checkDigit } from "../src/gs1.js";

const TODAY = new Date("2026-09-25T12:00:00Z");
const GS = "\u001d";

test("check digit", () => {
  assert.equal(checkDigit("410000160117"), "9");
  assert.equal(checkDigit("0385601323664"), "9");
});

test("normalizeGtin pads to 14 and validates", () => {
  assert.deepEqual(normalizeGtin("4100001601179"), { key14: "04100001601179", kind: "ean13", valid: true });
  assert.deepEqual(normalizeGtin("03856013236649"), { key14: "03856013236649", kind: "gtin14", valid: true });
  assert.deepEqual(normalizeGtin("012345678905"), { key14: "00012345678905", kind: "upca", valid: true });
  assert.deepEqual(normalizeGtin("96385074"), { key14: "00000000096385074".slice(-14), kind: "ean8", valid: true });
  assert.equal(normalizeGtin("4100001601170").valid, false);
  assert.equal(normalizeGtin("hello").key14, null);
  assert.equal(normalizeGtin("12345").key14, null);
});

test("gs1Date handles DD=00 and centuries", () => {
  assert.deepEqual(gs1Date("280800", TODAY), { iso: "2028-08-31", precision: "month" });
  assert.deepEqual(gs1Date("270215", TODAY), { iso: "2027-02-15", precision: "day" });
  assert.deepEqual(gs1Date("240200", TODAY), { iso: "2024-02-29", precision: "month" });
  assert.equal(gs1Date("991231", TODAY).iso, "1999-12-31");
  assert.equal(gs1Date("271301", TODAY), null);
});

test("parses the example pack DataMatrix with FNC1 and GS", () => {
  const p = parseGs1("]d2" + "0103856013236649172808001033655" + "2" + GS + "21XYZ", TODAY);
  assert.equal(p.isGs1, true);
  assert.equal(p.gtin, "03856013236649");
  assert.equal(p.key14, "03856013236649");
  assert.equal(p.expiry, "2028-08-31");
  assert.equal(p.expiryPrecision, "month");
  assert.equal(p.lot, "336552");
  assert.equal(p.serial, "XYZ");
  assert.equal(p.valid, true);
});

test("variable fields end at GS", () => {
  const p = parseGs1("010385601323664910336552" + GS + "172808002112345", TODAY);
  assert.equal(p.lot, "336552");
  assert.equal(p.expiry, "2028-08-31");
  assert.equal(p.serial, "12345");
});

test("accepts bytes, HRI and Digital Link", () => {
  const bytes = new Uint8Array([...("010385601323664910336552" + GS + "17280800")].map((c) => c.charCodeAt(0)));
  assert.equal(parseGs1(bytes, TODAY).lot, "336552");
  const hri = parseGs1("(01)03856013236649(17)280800(10)336552", TODAY);
  assert.equal(hri.isGs1, true);
  assert.equal(hri.expiry, "2028-08-31");
  assert.equal(hri.lot, "336552");
  const dl = parseGs1("https://id.gs1.org/01/03856013236649/10/336552?17=280800", TODAY);
  assert.equal(dl.isGs1, true);
  assert.equal(dl.gtin, "03856013236649");
  assert.equal(dl.lot, "336552");
  assert.equal(dl.expiry, "2028-08-31");
});

test("7003 and unknown AI tail", () => {
  const p = parseGs1("0103856013236649" + "70032808011230" + "10AB" + GS + "9912", TODAY);
  assert.equal(p.ais["7003"], "2808011230");
  assert.equal(p.lot, "AB");
  assert.equal(p.ais["99"], "12");
});

test("plain EAN and free text classify", () => {
  const ean = classifyScan("4100001601179", TODAY);
  assert.equal(ean.key14, "04100001601179");
  assert.equal(ean.kind, "ean13");
  assert.equal(ean.display, "4100001601179");
  assert.equal(ean.isGs1, false);
  const txt = classifyScan("https://example.com/x", TODAY);
  assert.equal(txt.key14, "raw:https://example.com/x");
  assert.equal(txt.kind, "qr");
  assert.equal(classifyScan("   "), null);
  const dm = classifyScan("]d20103856013236649172808001033655", TODAY);
  assert.equal(dm.kind, "datamatrix");
  assert.equal(dm.display, "03856013236649");
});

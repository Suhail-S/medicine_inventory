import test from "node:test";
import assert from "node:assert/strict";
import { parsePrintedDate } from "../src/dates.js";

test("printed expiry formats", () => {
  const month = (iso) => ({ iso, precision: "month" });
  const day = (iso) => ({ iso, precision: "day" });
  assert.deepEqual(parsePrintedDate("08 2028"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("EXP: 08/2028"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("08/28"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("0828"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("2028-08"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("Aug 2028"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("AUG28"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("August 2028"), month("2028-08-31"));
  assert.deepEqual(parsePrintedDate("2028-08-31"), day("2028-08-31"));
  assert.deepEqual(parsePrintedDate("31/08/2028"), day("2028-08-31"));
  assert.deepEqual(parsePrintedDate("31.08.28"), day("2028-08-31"));
  assert.deepEqual(parsePrintedDate("31 AUG 2028"), day("2028-08-31"));
  assert.deepEqual(parsePrintedDate("Exp. 02/2027"), month("2027-02-28"));
  assert.deepEqual(parsePrintedDate("280831"), day("2028-08-31"));
  assert.equal(parsePrintedDate(""), null);
  assert.equal(parsePrintedDate("13/2028"), null);
  assert.equal(parsePrintedDate("not a date"), null);
  assert.equal(parsePrintedDate("31/02/2028"), null);
});

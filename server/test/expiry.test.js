import test from "node:test";
import assert from "node:assert/strict";
import { expiryStatus, daysUntil, worstStatus, nearestExpiry } from "../src/expiry.js";

const T = "2026-09-25";

test("daysUntil", () => {
  assert.equal(daysUntil("2026-09-25", T), 0);
  assert.equal(daysUntil("2026-09-26", T), 1);
  assert.equal(daysUntil("2026-09-24", T), -1);
  assert.equal(daysUntil(null, T), null);
});

test("expiryStatus boundaries", () => {
  assert.equal(expiryStatus("2026-09-24", T), "expired");
  assert.equal(expiryStatus("2026-09-25", T), "soon");
  assert.equal(expiryStatus("2026-12-24", T, 90), "soon");
  assert.equal(expiryStatus("2026-12-25", T, 90), "ok");
  assert.equal(expiryStatus(null, T), "unknown");
  assert.equal(expiryStatus("2026-10-01", T, 3), "ok");
});

test("worstStatus and nearestExpiry", () => {
  const units = [{ expiry: "2027-01-01" }, { expiry: "2026-01-01" }, { expiry: null }];
  assert.equal(worstStatus(units, T), "expired");
  assert.equal(worstStatus([{ expiry: null }], T), "unknown");
  assert.equal(worstStatus([], T), "none");
  assert.equal(nearestExpiry(units), "2026-01-01");
  assert.equal(nearestExpiry([{ expiry: null }]), null);
});

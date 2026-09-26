import test from "node:test";
import assert from "node:assert/strict";

process.env.DB_PATH = ":memory:";
process.env.LOOKUP_ENABLED = "0";
process.env.PUBLIC_DIR = "/nonexistent";
const { createApp } = await import("../src/app.js");

const server = createApp().listen(0);
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};
const TODAY = "2026-09-25";
const GS = "\u001d";
const DM = "]d20103856013236649172808001033655" + "2" + GS + "21EAZN8W407";

test.after(() => server.close());

test("health and catalog", async () => {
  assert.equal((await call("GET", "/api/health")).body.ok, true);
  const c = (await call("GET", "/api/catalog")).body;
  assert.ok(c.categories.length > 5);
  assert.ok(c.forms.some((f) => f.key === "spray"));
});

let productId;

test("scan unknown DataMatrix → no product, GS1 fields decoded", async () => {
  const r = await call("POST", "/api/scan", { raw: DM, today: TODAY });
  assert.equal(r.status, 200);
  assert.equal(r.body.product, null);
  assert.equal(r.body.code.key14, "03856013236649");
  assert.equal(r.body.code.isGs1, true);
  assert.equal(r.body.gs1.expiry, "2028-08-31");
  assert.equal(r.body.gs1.expiryPrecision, "month");
  assert.equal(r.body.gs1.lot, "336552");
  assert.equal(r.body.gs1.serial, "EAZN8W407");
  assert.equal(r.body.lookup, null);
});

test("create product with barcode and first pack", async () => {
  const r = await call("POST", "/api/products", {
    name: "Meralys HA 0.1%",
    brand: "Meralys",
    generic: "Sodium hyaluronate",
    person: "Suhail",
    prescription: "2 sprays each nostril, twice a day for 7 days",
    imageData: "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]).toString("base64"),
    strength: "0.1% 10 ml",
    form: "spray",
    category: "nose",
    tags: ["Blocked nose", "runny nose", "blocked nose"],
    barcode: { display: "03856013236649", kind: "datamatrix" },
    unit: { expiry: "2028-08-31", expiryPrecision: "month", lot: "336552", serial: "EAZN8W407" },
    today: TODAY,
  });
  assert.equal(r.status, 201);
  productId = r.body.id;
  assert.deepEqual(r.body.tags, ["blocked nose", "runny nose"]);
  assert.equal(r.body.generic, "Sodium hyaluronate");
  assert.equal(r.body.person, "Suhail");
  assert.match(r.body.prescription, /twice a day/);
  assert.match(r.body.imageUrl, /^\/api\/products\/\d+\/image\?v=/);
  assert.equal(r.body.qty, 1);
  assert.equal(r.body.status, "ok");
  assert.equal(r.body.units[0].lot, "336552");
  assert.deepEqual(r.body.barcodes, ["03856013236649"]);
});

test("name is required", async () => {
  assert.equal((await call("POST", "/api/products", { name: " " })).status, 400);
});

test("scan the same DataMatrix → known product", async () => {
  const r = await call("POST", "/api/scan", { raw: DM, today: TODAY });
  assert.equal(r.body.product.id, productId);
  assert.equal(r.body.units.length, 1);
});

test("pharmacy EAN sticker: unknown, then aliased to the same product", async () => {
  let r = await call("POST", "/api/scan", { raw: "4100001601179", today: TODAY });
  assert.equal(r.body.product, null);
  assert.equal(r.body.code.kind, "ean13");
  r = await call("POST", `/api/products/${productId}/barcodes`, { display: "4100001601179" });
  assert.equal(r.status, 201);
  assert.equal(r.body.code14, "04100001601179");
  r = await call("POST", "/api/scan", { raw: "4100001601179", today: TODAY });
  assert.equal(r.body.product.id, productId);
  // the alias cannot be claimed by another product
  const other = await call("POST", "/api/products", { name: "Other" });
  r = await call("POST", `/api/products/${other.body.id}/barcodes`, { display: "4100001601179" });
  assert.equal(r.status, 409);
  assert.equal(r.body.product.id, productId);
  await call("DELETE", `/api/products/${other.body.id}`);
});

test("creating a second product with a barcode someone else just used is refused with the owner", async () => {
  const r = await call("POST", "/api/products", { name: "Duplicate attempt", barcodes: [{ display: "4100001601179" }], unit: { expiry: "2027-01-31" } });
  assert.equal(r.status, 409);
  assert.equal(r.body.product.id, productId);
  assert.equal((await call("GET", `/api/products?q=duplicate&all=1`)).body.length, 0);
});

test("search by purpose tag and category", async () => {
  let list = (await call("GET", `/api/products?q=runny&today=${TODAY}`)).body;
  assert.equal(list.length, 1);
  list = (await call("GET", `/api/products?category=pain&today=${TODAY}`)).body;
  assert.equal(list.length, 0);
  list = (await call("GET", `/api/products?q=hyaluronate&today=${TODAY}`)).body;
  assert.equal(list.length, 1);
  list = (await call("GET", `/api/products?q=suhail&today=${TODAY}`)).body;
  assert.equal(list.length, 1);
  const cat = (await call("GET", "/api/catalog")).body;
  assert.deepEqual(cat.people.slice(0, 3), ["Child", "Me", "Partner"]);
  list = (await call("GET", `/api/products?q=meralys&today=${TODAY}`)).body;
  assert.equal(list[0].id, productId);
});

test("similar products guard", async () => {
  let r = (await call("GET", `/api/products/similar?name=${encodeURIComponent("meralys ha nasal")}&today=${TODAY}`)).body;
  assert.equal(r.length, 1);
  assert.equal(r[0].id, productId);
  r = (await call("GET", `/api/products/similar?name=panadol&generic=${encodeURIComponent("sodium hyaluronate 0.1")}&today=${TODAY}`)).body;
  assert.equal(r[0]?.id, productId);
  r = (await call("GET", `/api/products/similar?name=panadol&today=${TODAY}`)).body;
  assert.equal(r.length, 0);
});

test("expired packs stay in stock until thrown out by hand", async () => {
  let r = await call("POST", `/api/products/${productId}/units`, { expiry: "2026-01-31", lot: "OLD", count: 2, today: TODAY });
  assert.equal(r.status, 201);
  assert.equal(r.body.product.qty, 3);
  assert.equal(r.body.product.status, "expired");
  assert.equal(r.body.product.expiredCount, 2);
  const [oldId] = r.body.ids;

  const ex = (await call("GET", `/api/expiring?today=${TODAY}`)).body;
  assert.equal(ex.counts.expired, 2);
  assert.equal(ex.expired[0].productName, "Meralys HA 0.1%");
  assert.equal(ex.expired[0].productPerson, "Suhail");
  assert.ok("productImageUrl" in ex.expired[0]);
  assert.equal(ex.counts.soon, 0);

  // still listed on the product after time passes; nothing auto-removes it
  let d = (await call("GET", `/api/products/${productId}?today=2027-01-01`)).body;
  assert.equal(d.units.length, 3);

  r = await call("POST", `/api/units/${oldId}/remove`, { reason: "expired", today: TODAY });
  assert.equal(r.status, 200);
  assert.equal(r.body.unit.removedReason, "expired");
  assert.equal(r.body.product.qty, 2);
  assert.equal((await call("POST", `/api/units/${oldId}/remove`, { reason: "expired" })).status, 409);

  r = await call("POST", `/api/units/${oldId}/restore`, { today: TODAY });
  assert.equal(r.body.product.qty, 3);
  await call("POST", `/api/units/${oldId}/remove`, { reason: "expired" });
  d = (await call("GET", `/api/products/${productId}?today=${TODAY}`)).body;
  assert.equal(d.units.length, 2);
  assert.equal(d.removed.length, 1);
});

test("take out a pack (used up) and soon status", async () => {
  const d = (await call("GET", `/api/products/${productId}?today=${TODAY}`)).body;
  const good = d.units.find((u) => u.lot === "336552");
  const r = await call("POST", `/api/units/${good.id}/remove`, { reason: "used", today: TODAY });
  assert.equal(r.body.unit.status, "removed");
  const soon = (await call("GET", `/api/products/${productId}?today=2028-07-01`)).body;
  // remaining pack expired 2026-01-31 → expired at any later date
  assert.equal(soon.status, "expired");
  await call("PATCH", `/api/units/${soon.units[0].id}`, { expiry: "2028-09-01", expiryPrecision: "day" });
  const s2 = (await call("GET", `/api/products/${productId}?today=2028-07-01`)).body;
  assert.equal(s2.status, "soon");
  assert.equal(s2.nearestExpiry, "2028-09-01");
});

test("a just-added pack can be hard-deleted (undo)", async () => {
  const r = await call("POST", `/api/products/${productId}/units`, { expiry: "2029-01-31", expiryPrecision: "month", today: TODAY });
  const before = r.body.product.qty;
  const d = await call("DELETE", `/api/units/${r.body.ids[0]}`);
  assert.equal(d.status, 200);
  assert.equal(d.body.product.qty, before - 1);
  assert.equal((await call("DELETE", `/api/units/${r.body.ids[0]}`)).status, 404);
});

test("delete refuses while packs remain unless forced", async () => {
  assert.equal((await call("DELETE", `/api/products/${productId}`)).status, 409);
  assert.equal((await call("DELETE", `/api/products/${productId}?force=1`)).status, 200);
  assert.equal((await call("GET", `/api/products/${productId}`)).status, 404);
  assert.equal((await call("POST", "/api/scan", { raw: "4100001601179" })).body.product, null);
});

test("identify route runs end to end (decode path, model disabled in tests)", async () => {
  const png = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]).toString("base64");
  const r = await call("POST", "/api/identify", { images: [png], codes: ["4100001601179", "]d20103856013236649172808001033655" + "2" + GS + "21X"], today: TODAY });
  assert.equal(r.status, 202);
  let j;
  for (let i = 0; i < 50; i++) {
    await new Promise((res) => setTimeout(res, 100));
    j = (await call("GET", `/api/identify/${r.body.id}`)).body;
    if (j.state === "done" || j.state === "error") break;
  }
  assert.equal(j.state, "done", j.error);
  assert.deepEqual(j.result.codes.map((c) => c.display).sort(), ["03856013236649", "4100001601179"]);
  assert.equal(j.result.unit.expiry, "2028-08-31");
  assert.equal(j.result.ambiguous, false);
  // two different GS1 packs in one scan is flagged
  const r2 = await call("POST", "/api/identify", { images: [png], codes: ["]d20103856013236649172808001033655" + "2" + GS + "21X", "]d20106291107936833172608311" + "0B00123I"], today: TODAY });
  for (let i = 0; i < 50; i++) {
    await new Promise((res) => setTimeout(res, 100));
    j = (await call("GET", `/api/identify/${r2.body.id}`)).body;
    if (j.state === "done" || j.state === "error") break;
  }
  assert.equal(j.state, "done", j.error);
  assert.equal(j.result.ambiguous, true);
});

test("bad input", async () => {
  assert.equal((await call("POST", "/api/scan", { raw: "" })).status, 400);
  assert.equal((await call("GET", "/api/nope")).status, 404);
});

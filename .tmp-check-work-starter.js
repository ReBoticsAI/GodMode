const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");

function cols(table) {
  return core.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
}

for (const t of [
  "marketplace_orders",
  "marketplace_entitlements",
  "marketplace_purchases",
  "catalog_installs",
]) {
  try {
    console.log(t, cols(t));
  } catch (e) {
    console.log(t, "MISSING", String(e.message || e));
  }
}

const orders = core
  .prepare(
    `SELECT * FROM marketplace_orders ORDER BY created_at DESC LIMIT 8`
  )
  .all();
console.log("orders", JSON.stringify(orders, null, 2));

try {
  const ents = core
    .prepare(`SELECT * FROM marketplace_entitlements ORDER BY created_at DESC LIMIT 8`)
    .all();
  console.log("ents", JSON.stringify(ents, null, 2));
} catch (e) {
  console.log("ents err", String(e.message || e));
}

try {
  const purchases = core
    .prepare(`SELECT * FROM marketplace_purchases ORDER BY created_at DESC LIMIT 8`)
    .all();
  console.log("purchases", JSON.stringify(purchases, null, 2));
} catch (e) {
  console.log("purchases err", String(e.message || e));
}

try {
  const installs = core
    .prepare(`SELECT * FROM catalog_installs ORDER BY created_at DESC LIMIT 8`)
    .all();
  console.log("installs", JSON.stringify(installs, null, 2));
} catch (e) {
  console.log("installs err", String(e.message || e));
}

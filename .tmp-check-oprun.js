const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");

const run = core
  .prepare(`SELECT * FROM operation_runs WHERE id=?`)
  .get("32050c34-ae15-41c2-9c7d-5abb1d90a005");
console.log("run", JSON.stringify(run, null, 2));

const recent = core
  .prepare(
    `SELECT id, object_type, action, status, error, created_at, updated_at
     FROM operation_runs
     ORDER BY created_at DESC LIMIT 8`
  )
  .all();
console.log("recent", JSON.stringify(recent, null, 2));

const installs = core
  .prepare(`SELECT * FROM catalog_installs ORDER BY installed_at DESC LIMIT 10`)
  .all();
console.log("installs", JSON.stringify(installs, null, 2));

const orders = core
  .prepare(
    `SELECT id, catalog_entry_id, status, delivered_at, updated_at
     FROM marketplace_orders
     WHERE catalog_entry_id IN ('work-starter-pack','productivity-skills-pack')`
  )
  .all();
console.log("orders", JSON.stringify(orders, null, 2));

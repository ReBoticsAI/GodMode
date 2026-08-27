const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");
const cols = core.prepare("PRAGMA table_info(marketplace_official_catalog)").all();
console.log("cols", cols.map((c) => c.name).join(","));
const rows = core
  .prepare(
    "SELECT entry_id, title, price_cents, status, install_type FROM marketplace_official_catalog ORDER BY sort_order, title"
  )
  .all();
console.log(JSON.stringify(rows, null, 2));

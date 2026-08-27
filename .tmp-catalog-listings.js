const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const rows = c
  .prepare(
    `SELECT id, title, status, price_cents, seller_user_id, catalog_entry_id, updated_at
     FROM marketplace_listings
     WHERE catalog_entry_id IN ('community-ping','workspace-pulse')
     ORDER BY updated_at DESC`
  )
  .all();
console.log(JSON.stringify(rows, null, 2));

const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const rows = c
  .prepare(
    `SELECT id, title, status, price_cents, seller_user_id, catalog_entry_id, updated_at
     FROM marketplace_listings
     WHERE seller_user_id IN (
       'd2921d30-ffff-4a7c-8881-6c21a38f085f',
       'f84459da-be7b-4c56-8a25-1d530e3e39d5'
     )
     ORDER BY updated_at DESC LIMIT 20`
  )
  .all();
console.log(JSON.stringify(rows, null, 2));

const cols = c.prepare(`PRAGMA table_info(marketplace_listings)`).all().map((r) => r.name);
console.log("cols", cols.filter((n) => /seller|user|tenant/i.test(n)));

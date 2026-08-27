const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const uid = "d2921d30-ffff-4a7c-8881-6c21a38f085f";
const tables = c
  .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%seller%' OR name LIKE '%github%' OR name LIKE '%stripe%' OR name LIKE '%tos%' ORDER BY name`)
  .all();
console.log("tables", tables.map((t) => t.name));

for (const name of [
  "seller_profiles",
  "marketplace_seller_profiles",
  "user_github_accounts",
  "github_connections",
  "stripe_connect_accounts",
  "seller_stripe_accounts",
  "marketplace_tos_acceptances",
]) {
  try {
    const cols = c.prepare(`PRAGMA table_info(${name})`).all();
    if (!cols.length) continue;
    console.log("\n==", name, "==");
    console.log(JSON.stringify(c.prepare(`SELECT * FROM ${name} WHERE user_id=? OR email=?`).all(uid, "test@godmode.software"), null, 2));
  } catch (e) {
    // skip
  }
}

// broader search
const all = c.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((r) => r.name);
for (const name of all) {
  try {
    const cols = c.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name);
    if (!cols.includes("user_id")) continue;
    const rows = c.prepare(`SELECT * FROM ${name} WHERE user_id=? LIMIT 5`).all(uid);
    if (rows.length) console.log("\nfound in", name, JSON.stringify(rows, null, 2));
  } catch {}
}

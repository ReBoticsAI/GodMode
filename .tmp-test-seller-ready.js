const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const uid = "d2921d30-ffff-4a7c-8881-6c21a38f085f";

console.log("tos", c.prepare(`SELECT * FROM marketplace_tos_acceptances WHERE user_id=?`).all(uid));
console.log("seller_acct", c.prepare(`SELECT * FROM marketplace_seller_accounts WHERE user_id=?`).all(uid));

// github in user db?
const fs = require("fs");
const path = `/data/users/${uid}`;
console.log("user dir exists", fs.existsSync(path), fs.existsSync(path) ? fs.readdirSync(path).slice(0, 20) : null);
if (fs.existsSync(`${path}/user.sqlite`)) {
  const u = new Database(`${path}/user.sqlite`);
  const tables = u.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((r) => r.name);
  console.log("user tables", tables.filter((t) => /github|vault|secret|integration/i.test(t)));
  for (const t of tables) {
    try {
      const cols = u.prepare(`PRAGMA table_info(${t})`).all().map((x) => x.name);
      if (cols.some((x) => /github|login/i.test(x))) {
        console.log(t, u.prepare(`SELECT * FROM ${t} LIMIT 5`).all());
      }
    } catch {}
  }
}

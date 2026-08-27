const Database = require("better-sqlite3");
const fs = require("fs");

for (const dbPath of ["/data/Cloud.sqlite", "/data/Users.sqlite", "/data/core.sqlite"]) {
  if (!fs.existsSync(dbPath)) {
    console.log("missing", dbPath);
    continue;
  }
  const db = new Database(dbPath, { readonly: true });
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((r) => r.name);
  console.log("\n==", dbPath, "tables", tables.length);
  console.log(tables.filter((n) => /user|admin|official|market/i.test(n)).join(", "));
  if (tables.includes("users")) {
    const u = db
      .prepare("SELECT id, email, is_admin FROM users WHERE email LIKE '%dane%' OR email LIKE '%admin%' LIMIT 10")
      .all();
    console.log("users sample", JSON.stringify(u));
  }
}

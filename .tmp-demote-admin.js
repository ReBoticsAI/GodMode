const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");
core.prepare("UPDATE users SET is_admin=0, updated_at=datetime('now') WHERE email=?").run(
  "daneschell@gmail.com"
);
const after = core
  .prepare("SELECT email, is_admin FROM users WHERE email=?")
  .get("daneschell@gmail.com");
console.log(JSON.stringify(after));

const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");
const email = "daneschell@gmail.com";
const before = core
  .prepare("SELECT id, email, is_admin FROM users WHERE email=?")
  .get(email);
console.log("before", JSON.stringify(before));
core.prepare("UPDATE users SET is_admin=1, updated_at=datetime('now') WHERE email=?").run(email);
const after = core
  .prepare("SELECT id, email, is_admin FROM users WHERE email=?")
  .get(email);
console.log("after", JSON.stringify(after));

const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const uid = "d2921d30-ffff-4a7c-8881-6c21a38f085f";
console.log("tos", c.prepare(`SELECT * FROM marketplace_tos_acceptances WHERE user_id=?`).all(uid));
console.log("seller_acct", c.prepare(`SELECT id,user_id,stripe_connect_account_id,onboarding_status,public_handle,updated_at FROM marketplace_seller_accounts WHERE user_id=?`).all(uid));

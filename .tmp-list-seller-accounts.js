const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");

const sellerSubs = core
  .prepare(
    `SELECT id, user_id, email, plan_id, status, stripe_subscription_id, access_revoked, updated_at
     FROM saas_subscriptions WHERE plan_id='seller' ORDER BY updated_at DESC`
  )
  .all();
console.log("seller_subs", JSON.stringify(sellerSubs, null, 2));

const gmUsers = core
  .prepare(`SELECT id, email FROM users WHERE email LIKE '%@godmode.software'`)
  .all();
console.log("gm_users", JSON.stringify(gmUsers, null, 2));

for (const u of gmUsers) {
  const hint =
    u.email.split("@")[0].length <= 2
      ? `${u.email[0]}*@${u.email.split("@")[1]}`
      : `${u.email.slice(0, 2)}***@${u.email.split("@")[1]}`;
  console.log("hint", u.email, "->", hint);
}

const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");
const userId = "14524657-533a-4e5b-99f6-00d770f8ec5c";

const orders = core
  .prepare(
    `SELECT id, status, amount_cents, platform_fee_cents, provider, provider_ref,
            catalog_entry_id, listing_id, created_at, paid_at
     FROM marketplace_orders
     WHERE buyer_user_id=?
     ORDER BY created_at DESC LIMIT 8`
  )
  .all(userId);
console.log("orders", JSON.stringify(orders, null, 2));

const ents = core
  .prepare(
    `SELECT id, listing_id, status, source, created_at
     FROM marketplace_entitlements
     WHERE buyer_user_id=?
     ORDER BY created_at DESC LIMIT 10`
  )
  .all(userId);
console.log("entitlements", JSON.stringify(ents, null, 2));

// catalog installs if table exists
try {
  const installs = core
    .prepare(
      `SELECT id, entry_id, entry_title, installed_at, tenant_id
       FROM catalog_installs
       WHERE user_id=? OR entry_id='productivity-skills-pack'
       ORDER BY installed_at DESC LIMIT 10`
    )
    .all(userId);
  console.log("catalog_installs", JSON.stringify(installs, null, 2));
} catch (e) {
  console.log("catalog_installs_err", String(e.message || e));
}

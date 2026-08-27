const Database = require("better-sqlite3");
const core = new Database("/data/Cloud.sqlite");

const email = "test@godmode.software";
const user = core
  .prepare(`SELECT id, email, display_name FROM users WHERE lower(email)=?`)
  .get(email.toLowerCase());
if (!user) {
  console.error("user missing");
  process.exit(1);
}
console.log("user", user);

const memberships = core
  .prepare(
    `SELECT tm.tenant_id, tm.role, t.name, t.slug, t.is_operator
     FROM tenant_memberships tm
     JOIN tenants t ON t.id = tm.tenant_id
     WHERE tm.user_id=?`
  )
  .all(user.id);
console.log("memberships_before", JSON.stringify(memberships, null, 2));

const sellerAcct = core
  .prepare(
    `SELECT id, listing_tenant_id FROM marketplace_seller_accounts WHERE user_id=?`
  )
  .get(user.id);
console.log("seller_account", sellerAcct);

// Drop memberships for non-operator personal workspaces so Seller lands on NoWorkspaceGate.
// Keep tenants rows that might be listing tenants; wipe personal workspace DBs.
for (const m of memberships) {
  if (m.is_operator) {
    console.log("skip operator", m.tenant_id);
    continue;
  }
  if (sellerAcct?.listing_tenant_id && sellerAcct.listing_tenant_id === m.tenant_id) {
    // Listing-only tenants should not have memberships; remove membership only.
    core.prepare(`DELETE FROM tenant_memberships WHERE user_id=? AND tenant_id=?`).run(user.id, m.tenant_id);
    console.log("removed listing-tenant membership", m.tenant_id);
    continue;
  }
  // Wipe accidental personal workspace
  core.prepare(`DELETE FROM tenant_memberships WHERE tenant_id=?`).run(m.tenant_id);
  core.prepare(`DELETE FROM share_grants WHERE owner_tenant_id=? OR grantee_tenant_id=?`).run(m.tenant_id, m.tenant_id);
  try {
    core.prepare(`DELETE FROM bridge_connections WHERE owner_tenant_id=?`).run(m.tenant_id);
  } catch {}
  core.prepare(`DELETE FROM tenants WHERE id=? AND is_operator=0`).run(m.tenant_id);
  console.log("wiped tenant row", m.tenant_id, m.name);
}

const after = core
  .prepare(
    `SELECT tm.tenant_id, t.name FROM tenant_memberships tm
     JOIN tenants t ON t.id = tm.tenant_id WHERE tm.user_id=?`
  )
  .all(user.id);
console.log("memberships_after", after);

const sub = core
  .prepare(
    `SELECT plan_id, status FROM saas_subscriptions WHERE user_id=? ORDER BY updated_at DESC LIMIT 1`
  )
  .get(user.id);
console.log("subscription", sub);

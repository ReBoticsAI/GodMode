const Database = require("better-sqlite3");
const c = new Database("/data/Cloud.sqlite");
const uid = "d2921d30-ffff-4a7c-8881-6c21a38f085f";
const rows = c
  .prepare(
    `SELECT id, title, status, price_cents, seller_user_id, catalog_entry_id, updated_at
     FROM marketplace_listings
     WHERE seller_user_id=? OR (catalog_entry_id='community-ping' AND updated_at > '2026-08-27 19:00:00')
     ORDER BY updated_at DESC`
  )
  .all(uid);
console.log(JSON.stringify(rows, null, 2));

const withPayout = c
  .prepare(
    `SELECT l.id, l.title, l.seller_user_id, l.price_cents, l.status,
            sa.stripe_connect_account_id, sa.onboarding_status,
            CASE WHEN sa.stripe_connect_account_id IS NOT NULL
              OR sa.paypal_merchant_id IS NOT NULL
              OR sa.metamask_address IS NOT NULL THEN 1 ELSE 0 END AS payout_ready
     FROM marketplace_listings l
     LEFT JOIN marketplace_seller_accounts sa ON sa.user_id = l.seller_user_id
     WHERE l.seller_user_id=?`
  )
  .all(uid);
console.log("with_payout", JSON.stringify(withPayout, null, 2));

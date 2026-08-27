const Database = require("better-sqlite3");
const path = require("path");

async function main() {
  // Import Bridge compiled service from /app
  const mod = await import(
    "/app/apps/bridge/dist/services/marketplace-official-catalog.js"
  );
  const core = new Database("/data/Cloud.sqlite");
  // Ensure schema columns expected by upsert exist (older Cloud DB may lack plugin_digest)
  const cols = new Set(
    core.prepare("PRAGMA table_info(marketplace_official_catalog)").all().map((c) => c.name)
  );
  if (!cols.has("plugin_digest")) {
    core.prepare("ALTER TABLE marketplace_official_catalog ADD COLUMN plugin_digest TEXT").run();
    console.log("added plugin_digest column");
  }
  if (!cols.has("verified_publisher")) {
    core
      .prepare(
        "ALTER TABLE marketplace_official_catalog ADD COLUMN verified_publisher INTEGER NOT NULL DEFAULT 1"
      )
      .run();
    console.log("added verified_publisher column");
  }

  const sync = await mod.syncOfficialCatalogFromPublicFeed(core);
  console.log(
    JSON.stringify(
      {
        upserted: sync.upserted,
        skipped: sync.skipped,
        sourceUrl: sync.sourceUrl,
        pinAudit: sync.pinAudit,
      },
      null,
      2
    )
  );

  // Price Productivity Skills (bundle) at $1 for dogfood; fall back to first non-plugin
  const rows = core
    .prepare(
      "SELECT entry_id, title, install_type, price_cents FROM marketplace_official_catalog ORDER BY title"
    )
    .all();
  console.log("rows_before_price", JSON.stringify(rows));

  const preferred =
    rows.find((r) => /productivity/i.test(r.title) || /productivity/i.test(r.entry_id)) ||
    rows.find((r) => r.install_type === "clone") ||
    rows[0];
  if (!preferred) {
    console.error("no official rows after sync");
    process.exit(1);
  }
  core
    .prepare(
      "UPDATE marketplace_official_catalog SET price_cents=100, currency='usd', updated_at=datetime('now') WHERE entry_id=?"
    )
    .run(preferred.entry_id);
  const priced = core
    .prepare(
      "SELECT entry_id, title, install_type, price_cents, currency, status FROM marketplace_official_catalog WHERE entry_id=?"
    )
    .get(preferred.entry_id);
  console.log("priced", JSON.stringify(priced));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

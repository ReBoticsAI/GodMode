const Database = require("better-sqlite3");

async function main() {
  const mod = await import(
    "/app/apps/bridge/dist/services/marketplace-official-catalog.js"
  );
  const core = new Database("/data/Cloud.sqlite");

  const sync = await mod.syncOfficialCatalogFromPublicFeed(core);
  console.log(
    "sync",
    JSON.stringify({
      upserted: sync.upserted,
      skipped: sync.skipped,
      sourceUrl: sync.sourceUrl,
    })
  );

  const rows = core
    .prepare(
      "SELECT entry_id, title, install_type, price_cents FROM marketplace_official_catalog ORDER BY title"
    )
    .all();
  console.log("rows", JSON.stringify(rows, null, 2));

  const skip = new Set(["productivity-skills-pack"]);
  const target =
    rows.find(
      (r) =>
        !skip.has(r.entry_id) &&
        (/work starter/i.test(r.title) || /work-starter/i.test(r.entry_id))
    ) ||
    rows.find((r) => !skip.has(r.entry_id) && r.install_type === "clone") ||
    rows.find((r) => !skip.has(r.entry_id));

  if (!target) {
    console.error("no alternate official row to price");
    process.exit(1);
  }

  core
    .prepare(
      "UPDATE marketplace_official_catalog SET price_cents=100, currency='usd', updated_at=datetime('now') WHERE entry_id=?"
    )
    .run(target.entry_id);

  const priced = core
    .prepare(
      "SELECT entry_id, title, install_type, price_cents, currency, status FROM marketplace_official_catalog WHERE entry_id=?"
    )
    .get(target.entry_id);
  console.log("priced", JSON.stringify(priced));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

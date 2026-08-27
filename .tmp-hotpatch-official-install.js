const fs = require("fs");

const intelPath = "/app/apps/bridge/dist/kernel/domains/intelligence.js";
const catalogPath = "/app/apps/bridge/dist/services/marketplace-catalog.js";

let intel = fs.readFileSync(intelPath, "utf8");
const skillBefore =
  'writable: ["id", "name", "description", "body", "tools_json", "departments_json", "enabled", "status"]';
const skillAfter =
  'writable: ["id", "agent_id", "name", "description", "body", "tools_json", "departments_json", "enabled", "status"]';
const ruleBefore =
  'writable: ["id", "description", "body", "always_apply", "globs_json", "departments_json", "priority", "enabled", "status"]';
const ruleAfter =
  'writable: ["id", "agent_id", "description", "body", "always_apply", "globs_json", "departments_json", "priority", "enabled", "status"]';

if (!intel.includes(skillBefore)) {
  console.log("skill writable pattern not found (maybe already patched)");
} else {
  intel = intel.replace(skillBefore, skillAfter);
  console.log("patched Skill writable");
}
if (!intel.includes(ruleBefore)) {
  console.log("rule writable pattern not found (maybe already patched)");
} else {
  intel = intel.replace(ruleBefore, ruleAfter);
  console.log("patched Rule writable");
}
fs.writeFileSync(intelPath, intel);

let catalog = fs.readFileSync(catalogPath, "utf8");
// Patch findCatalogEntry: when source is saas-official, use resolveCatalogUrl()
const needle = "if (opts?.sourceCatalog) {\n        catalogs.push({\n            url: opts.sourceCatalog,\n            name: catalogSourceName(opts.sourceCatalog),\n        });";
const replacement = `const source = opts?.sourceCatalog?.trim() ?? "";
    if (source === "saas-official") {
        catalogs.push({ url: resolveCatalogUrl(), name: "Official" });
    }
    else if (source) {
        catalogs.push({
            url: source,
            name: catalogSourceName(source),
        });`;

if (!catalog.includes("saas-official")) {
  if (catalog.includes(needle)) {
    catalog = catalog.replace(needle, replacement);
    fs.writeFileSync(catalogPath, catalog);
    console.log("patched findCatalogEntry for saas-official");
  } else {
    // try minified-ish single line variants
    console.log("catalog needle not found; dumping nearby findCatalogEntry");
    const idx = catalog.indexOf("async function findCatalogEntry");
    console.log(catalog.slice(idx, idx + 800));
  }
} else {
  console.log("catalog already mentions saas-official");
}

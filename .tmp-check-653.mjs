import fs from "node:fs";

console.log("fs-tools", fs.existsSync("apps/bridge/src/services/coding/fs-tools.ts"));
const pl = fs.readFileSync("apps/bridge/src/services/plugin-lifecycle.ts", "utf8");
const m = pl.match(/resolveCodingRoot \} from "([^"]+)"/);
console.log("import", m?.[1]);
console.log("has deleteCodingRootPluginSource", pl.includes("deleteCodingRootPluginSource"));
const rt = fs.readFileSync("apps/bridge/src/plugins/runtime.ts", "utf8");
console.log("has allTools()", rt.includes("allTools()"));
console.log("has unregister(", rt.includes("unregister(pluginId"));

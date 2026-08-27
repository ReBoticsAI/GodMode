import fs from "node:fs";
const s = fs.readFileSync("apps/bridge/src/db.ts", "utf8");
const i = s.indexOf('id: "implement"');
console.log(s.slice(i, i + 700));
console.log(
  "mig",
  [...s.matchAll(/dogfood_v3|scaffold_domain_plugin_workflow_dogfood[^\n"]*/g)].map(
    (m) => m[0]
  )
);

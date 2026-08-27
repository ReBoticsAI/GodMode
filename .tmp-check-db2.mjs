import fs from "node:fs";
const s = fs.readFileSync("apps/bridge/src/db.ts", "utf8");
const i = s.indexOf('id: "implement"');
const chunk = s.slice(i, i + 1200);
for (const key of [
  "maxIterations",
  "timeoutMs",
  "autoApproveTools",
  "RecordAdapter",
  "blocked",
  "Finish",
]) {
  console.log(key, chunk.includes(key));
}
const j = chunk.indexOf("autoApproveTools");
console.log(chunk.slice(j, j + 280));

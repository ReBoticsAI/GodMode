import fs from "node:fs";
const raw = fs.readFileSync(".tmp-board-ready.json", "utf8").replace(/^\uFEFF/, "");
const j = JSON.parse(raw);
const items = j.items || j;
const by = new Map();
for (const it of items) {
  const st = String(it.status ?? "");
  if (!by.has(st)) by.set(st, []);
  by.get(st).push(it);
}
for (const st of [...by.keys()].sort()) {
  const arr = by.get(st);
  console.log(`\n== ${st} (${arr.length}) ==`);
  for (const a of arr) {
    const num = a.content?.number ?? a.number ?? "?";
    const pri = a.priority ?? "-";
    console.log(`#${num} [${pri}] ${a.title} | ${a.id}`);
  }
}

import Database from "better-sqlite3";
import {
  filterToolsByPolicy,
  LIGHT_TOOL_NAME_RE,
} from "./src/services/inference-router/index.ts";

const tenantPath =
  "C:/Users/dane/AppData/Roaming/GodMode/tenants/24ed3c83-7858-41e4-a24b-2266686333fe.sqlite";
const db = new Database(tenantPath, { readonly: true });
const tables = (
  db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as {
    name: string;
  }[]
).map((r) => r.name);
console.log(
  "agent-ish",
  tables.filter((t) => /agent|tool|ai_/i.test(t)).slice(0, 40)
);

for (const t of tables) {
  if (!/agent/i.test(t)) continue;
  try {
    const cols = (
      db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]
    ).map((c) => c.name);
    console.log(t, cols.join(","));
  } catch {
    /* ignore */
  }
}

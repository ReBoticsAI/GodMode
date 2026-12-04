#!/usr/bin/env node
/**
 * Capture feature screenshots with a fixed viewport and a demo account.
 *
 * Env:
 *   WEB_URL=http://127.0.0.1:5173
 *   DEMO_EMAIL / DEMO_PASSWORD
 *   FEATURE_SHOTS_DIR=artifacts/feature-shots
 *   ONLY=tasks,calendar,wiki   (optional subset)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, request } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseUrl = (process.env.WEB_URL ?? "http://127.0.0.1:5173").replace(/\/$/, "");
const email = process.env.DEMO_EMAIL?.trim();
const password = process.env.DEMO_PASSWORD;
const outDir = path.resolve(
  repoRoot,
  process.env.FEATURE_SHOTS_DIR ?? "artifacts/feature-shots"
);
const only = new Set(
  (process.env.ONLY ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);

if (!email || !password) {
  console.error("DEMO_EMAIL and DEMO_PASSWORD are required.");
  process.exit(1);
}

const targets = [
  ["home-hub", "/home"],
  ["chat-panel", "/home"],
  ["intelligence", "/home"],
  ["agent-mode", "/home"],
  ["ask-mode", "/home"],
  ["plan-mode", "/home"],
  ["model-picker", "/home"],
  ["slash-commands", "/home"],
  ["dms-and-channels", "/home"],
  ["structure", "/home"],
  ["workspace-structure", "/home"],
  ["personal-tools", "/home"],
  ["digital-you", "/home"],
  ["tasks", "/home?tab=tasks"],
  ["calendar", "/home?tab=calendar"],
  ["contacts", "/home?tab=contacts"],
  ["vault", "/home?tab=personal-vault"],
  ["notebooks", "/home?tab=notebooks"],
  ["wiki", "/home?tab=wiki"],
  ["marketplace", "/home?tab=marketplace"],
  ["settings", "/home?tab=settings"],
  ["notifications", "/home?tab=notifications"],
  ["bank", "/home?tab=bank"],
  ["shared", "/home?tab=shared"],
  ["shared-and-marketplace", "/home?tab=marketplace"],
  ["benchmarks", "/home?tab=benchmarks"],
  ["recursive-self-improvement", "/home?tab=benchmarks"],
  ["releases", "/home?tab=releases"],
  ["agents", "/home?tab=agents"],
  ["coding-stage", "/home?tab=write"],
  ["browser-stage", "/home?tab=browser"],
  ["computer-use", "/home?tab=computer"],
  ["objecttype-records", "/home?tab=records"],
  ["admin-updates", "/home?tab=admin"],
  ["godmode-inference", "/home?tab=inference-supply"],
  ["cursor-cloud", "/home?tab=personal-vault"],
  ["support", "/home"],
  ["connector", "/www/downloads"],
  ["desktop", "/www/downloads"],
  ["godmode-overview", "/?resource=site:overview"],
  ["godmode-overview-visitor", "/?resource=site:overview"],
  ["git-github-plugins", "/home?tab=marketplace"],
  ["plugin-pipeline", "/home?tab=marketplace"],
  ["model-harness-profiles", "/home?tab=settings"],
  ["artifacts", "/home?tab=agents"],
  ["memory", "/home?tab=agents"],
  ["reflection", "/home?tab=agents"],
  ["rules", "/home?tab=agents"],
  ["skills", "/home?tab=agents"],
  ["tools", "/home?tab=agents"],
  ["harness-components", "/home?tab=agents"],
];

const selected = targets
  .filter(([name]) => only.size === 0 || only.has(name))
  .map(([name, route]) => ({ name, route }));

/**
 * Text that only appears once the surface's real data has loaded. Waiting on
 * these avoids capturing the empty-state skeleton.
 */
const READY_TEXT = {
  "home-hub": ["Draft Q3 roadmap", "Team sync"],
  tasks: ["Draft Q3 roadmap"],
  calendar: ["Team sync"],
  wiki: ["Getting started with GodMode"],
  agents: ["Research Agent"],
  memory: ["Prefer concise bullet summaries"],
};

if (selected.length === 0) {
  console.error("No capture targets selected.");
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

const api = await request.newContext({ baseURL: baseUrl });
const login = await api.post("/api/auth/login", {
  data: { email, password },
});
if (!login.ok()) {
  console.error(`Login failed: ${login.status()} ${await login.text()}`);
  process.exit(1);
}
const storage = await api.storageState();
await api.dispose();

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 1,
  colorScheme: "light",
});
await context.addCookies(storage.cookies);
const page = await context.newPage();
page.setDefaultTimeout(20_000);

await page.goto(`${baseUrl}/home`, { waitUntil: "domcontentloaded" });
for (let i = 0; i < 20; i++) {
  const text = await page.locator("body").innerText().catch(() => "");
  if (!text.includes("Loading workspace") && text.trim()) break;
  await page.waitForTimeout(1000);
}

const results = [];
for (const target of selected) {
  const file = path.join(outDir, `${target.name}.png`);
  try {
    await page.goto(`${baseUrl}${target.route}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    for (const text of READY_TEXT[target.name] ?? []) {
      await page
        .waitForFunction(
          (needle) => document.body.innerText.includes(needle),
          text,
          { timeout: 25_000 }
        )
        .catch(() => {});
    }
    for (let i = 0; i < 20; i++) {
      const text = await page.locator("body").innerText().catch(() => "");
      if (
        !text.includes("Loading workspace") &&
        !text.includes("Loading…") &&
        !text.includes("Loading...") &&
        text.trim()
      ) {
        break;
      }
      await page.waitForTimeout(750);
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: file, fullPage: false });
    results.push({ name: target.name, ok: true, file });
    console.log(`captured ${target.name} -> ${path.relative(repoRoot, file)}`);
  } catch (err) {
    results.push({
      name: target.name,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    console.error(`failed ${target.name}: ${results.at(-1).error}`);
  }
}

await browser.close();
const failed = results.filter((result) => !result.ok);
console.log(
  `capture complete: ${results.length - failed.length}/${results.length} ok`
);
if (failed.length) process.exitCode = 1;

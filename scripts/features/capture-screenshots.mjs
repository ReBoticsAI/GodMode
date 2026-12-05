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
import { TARGETS } from "./feature-targets.mjs";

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

const selected = TARGETS.filter((target) => only.size === 0 || only.has(target.name));

if (selected.length === 0) {
  console.error("No capture targets selected.");
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

const api = await request.newContext({ baseURL: baseUrl });
const login = await api.post("/api/auth/login", { data: { email, password } });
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
let cookiesActive = false;
const activateCookies = async () => {
  if (cookiesActive) return;
  await context.addCookies(storage.cookies);
  cookiesActive = true;
};
await activateCookies();
const page = await context.newPage();
page.setDefaultTimeout(20_000);

async function waitForText(text, timeout = 25_000) {
  await page
    .waitForFunction((needle) => document.body.innerText.includes(needle), text, {
      timeout,
    })
    .catch(() => {});
}

async function clickText(text) {
  const exact = page.getByText(text, { exact: true }).first();
  if (await exact.isVisible().catch(() => false)) {
    await exact.click();
  } else {
    await page.getByText(text).first().click();
  }
  await page.waitForTimeout(600);
}

async function clickRole(role, name) {
  await page.getByRole(role, { name }).first().click();
  await page.waitForTimeout(600);
}

async function typeIntoComposer(text) {
  const composer = page
    .locator('textarea, [contenteditable="true"], input[placeholder*="Ask"]')
    .first();
  await composer.click();
  await page.keyboard.type(text);
  await page.waitForTimeout(600);
}

async function settle() {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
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
}

await page.goto(`${baseUrl}/home`, { waitUntil: "domcontentloaded" });
await settle();

const results = [];
for (const target of selected) {
  const file = path.join(outDir, `${target.name}.png`);
  try {
    if (target.visitor) {
      await context.clearCookies();
      cookiesActive = false;
    } else {
      await activateCookies();
    }

    if (target.preClickText) {
      for (const text of target.preClickText) await clickText(text);
    }
    await page.evaluate(
      (width) =>
        window.localStorage.setItem(
          "godmode.shell.drawerWidthPercent",
          String(width)
        ),
      target.drawerWidth ?? 50
    );
    await page.goto(`${baseUrl}${target.route}`, { waitUntil: "domcontentloaded" });
    await settle();

    for (const text of target.readyBefore ?? []) {
      await waitForText(text);
    }

    if (target.clickText) {
      for (const text of target.clickText) await clickText(text);
    }
    if (target.clickRole) {
      for (const step of target.clickRole) await clickRole(step.role, step.name);
    }
    if (target.closeDrawer) {
      const close = page.getByRole("button", { name: /^Close / }).first();
      if (await close.isVisible().catch(() => false)) {
        await close.click();
        await page.waitForTimeout(800);
      }
    }
    if (target.type) {
      await typeIntoComposer(target.type);
    }
    for (const text of target.ready ?? []) {
      await waitForText(text);
    }
    await page.waitForTimeout(1200);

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

const report = {
  capturedAt: new Date().toISOString(),
  viewport: { width: 1600, height: 1000 },
  results,
};
fs.writeFileSync(
  path.join(outDir, "report.json"),
  `${JSON.stringify(report, null, 2)}\n`
);

const failed = results.filter((result) => !result.ok);
console.log(`capture complete: ${results.length - failed.length}/${results.length} ok`);
if (failed.length) process.exitCode = 1;

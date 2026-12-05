#!/usr/bin/env node
/**
 * Record the README demo and marketing hero without ffmpeg.
 *
 * - Playwright records WebM.
 * - gifenc builds the README GIF from the same scripted tour screenshots.
 *
 * Env:
 *   WEB_URL=http://127.0.0.1:5173
 *   DEMO_EMAIL / DEMO_PASSWORD
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import gifenc from "gifenc";
const { GIFEncoder, applyPalette, quantize } = gifenc;
import { chromium, request } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseUrl = (process.env.WEB_URL ?? "http://127.0.0.1:5173").replace(/\/$/, "");
const email = process.env.DEMO_EMAIL?.trim();
const password = process.env.DEMO_PASSWORD;
const outDir = path.join(repoRoot, "artifacts", "video");
const tempVideoDir = fs.mkdtempSync(path.join(os.tmpdir(), "gm-demo-video-"));

if (!email || !password) {
  console.error("DEMO_EMAIL and DEMO_PASSWORD are required.");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

async function loginState() {
  const api = await request.newContext({ baseURL: baseUrl });
  const login = await api.post("/api/auth/login", { data: { email, password } });
  if (!login.ok()) {
    console.error(`Login failed: ${login.status()} ${await login.text()}`);
    process.exit(1);
  }
  const state = await api.storageState();
  await api.dispose();
  return state;
}

async function waitForShell(page) {
  for (let i = 0; i < 30; i++) {
    const text = await page.locator("body").innerText().catch(() => "");
    if (
      text.includes("Dashboard") &&
      text.includes("Digital Demo") &&
      !text.includes("Loading workspace") &&
      text.trim()
    ) {
      return;
    }
    await page.waitForTimeout(500);
  }
}

async function waitForDashboardData(page) {
  for (let i = 0; i < 30; i++) {
    const text = await page.locator("body").innerText().catch(() => "");
    if (text.includes("Draft Q3 roadmap")) return;
    await page.waitForTimeout(500);
  }
}

async function settle(page, ms = 1600) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

async function gotoSurface(page, route, readyText) {
  await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
  for (let i = 0; i < 24; i++) {
    const text = await page.locator("body").innerText().catch(() => "");
    if (readyText ? text.includes(readyText) : text.includes("Dashboard")) {
      break;
    }
    await page.waitForTimeout(250);
  }
  await settle(page, 1200);
}

const storage = await loginState();

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  colorScheme: "dark",
  recordVideo: { dir: tempVideoDir, size: { width: 1280, height: 720 } },
});
await context.addCookies(storage.cookies);

// Warm the app in the same context so the recorded tour starts close to ready.
// The warm page's video is discarded.
const warmPage = await context.newPage();
await warmPage.goto(`${baseUrl}/home`, { waitUntil: "domcontentloaded" });
await waitForShell(warmPage);
await warmPage.close();

const page = await context.newPage();
page.setDefaultTimeout(20_000);

const frames = [];
async function captureFrame() {
  const buffer = await page.screenshot({ type: "png" });
  frames.push(buffer);
}

await page.goto(`${baseUrl}/home`, { waitUntil: "domcontentloaded" });
await waitForShell(page);
await waitForDashboardData(page);
await settle(page, 2500);
await captureFrame();
await page.waitForTimeout(1200);
await captureFrame();

await gotoSurface(page, "/home?tab=tasks", "Draft Q3 roadmap");
await captureFrame();
await page.waitForTimeout(800);
await captureFrame();

await gotoSurface(page, "/home?tab=calendar", "Team sync");
await captureFrame();
await page.waitForTimeout(800);
await captureFrame();

await gotoSurface(page, "/home?tab=personal-vault", "Vault");
await captureFrame();
await page.waitForTimeout(800);
await captureFrame();

await gotoSurface(page, "/home?tab=marketplace", "Research Agent Pack");
await captureFrame();
await page.waitForTimeout(800);
await captureFrame();

await gotoSurface(page, "/home", "Draft Q3 roadmap");
await captureFrame();
await page.waitForTimeout(1200);
await captureFrame();

const video = page.video();
await context.close();
await browser.close();
const videoPath = await video.path();
fs.copyFileSync(videoPath, path.join(outDir, "demo.webm"));

// Poster is the first dashboard frame.
fs.writeFileSync(path.join(outDir, "godmode-hero-poster.png"), frames[0]);
fs.copyFileSync(
  path.join(outDir, "demo.webm"),
  path.join(outDir, "godmode-hero.webm")
);

const gif = GIFEncoder();
for (const buffer of frames) {
  const png = PNG.sync.read(buffer);
  const palette = quantize(png.data, 256);
  const index = applyPalette(png.data, palette);
  gif.writeFrame(index, png.width, png.height, {
    palette,
    delay: 1200,
  });
}
gif.finish();
fs.writeFileSync(path.join(outDir, "demo.gif"), gif.bytes());

console.log(`frames: ${frames.length}`);
console.log(`webm: ${path.relative(repoRoot, path.join(outDir, "demo.webm"))}`);
console.log(`gif: ${path.relative(repoRoot, path.join(outDir, "demo.gif"))}`);
console.log(`poster: ${path.relative(repoRoot, path.join(outDir, "godmode-hero-poster.png"))}`);

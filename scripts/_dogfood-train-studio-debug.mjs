import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";

const OUT =
  "C:\\Users\\dane\\AppData\\Local\\Cursor\\AgentStores\\cursor_agent_stores\\bc-8cc8f0f2-4992-4347-b044-e4371006f261\\files\\media\\dogfood";
fs.mkdirSync(OUT, { recursive: true });

const email = `studio-click-${Date.now()}@example.com`;
const password = "DogfoodTrain1!";
await fetch("http://127.0.0.1:3847/api/auth/signup", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password, name: "StudioClick" }),
});
const login = await (
  await fetch("http://127.0.0.1:3847/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
).json();
const c = `godmode_session=${login.sessionToken}`;

async function kernel(p, body) {
  const idem = crypto.randomUUID();
  let res = await fetch(`http://127.0.0.1:3847${p}`, {
    method: "POST",
    headers: {
      Cookie: c,
      "Content-Type": "application/json",
      "Idempotency-Key": idem,
    },
    body: JSON.stringify(body),
  });
  let j = await res.json();
  if (res.status === 428 && j?.error?.details?.confirmationId) {
    res = await fetch(`http://127.0.0.1:3847${p}`, {
      method: "POST",
      headers: {
        Cookie: c,
        "Content-Type": "application/json",
        "Idempotency-Key": idem,
        "X-Kernel-Confirmation": String(j.error.details.confirmationId),
      },
      body: JSON.stringify(body),
    });
    j = await res.json();
  }
  const opId = j?.result?.operationRunId;
  if (opId) {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 300));
      const op = await (
        await fetch(`http://127.0.0.1:3847/api/records/OperationRun/${opId}`, {
          headers: { Cookie: c },
        })
      ).json();
      if (["succeeded", "failed"].includes(op?.data?.status)) return op.data.status;
    }
  }
  return "unknown";
}

const pluginPath =
  "C:\\Users\\dane\\Desktop\\GodMode\\apps\\bridge\\data\\marketplace-plugins\\godmode-plugin-train";
console.log("reg", await kernel("/api/records/CatalogInstall/actions/register_local_plugin", { path: pluginPath }));
console.log("inst", await kernel("/api/records/CatalogInstall/actions/install_plugin", { plugin_id: "godmode-plugin-train" }));

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([
  { name: "godmode_session", value: login.sessionToken, domain: "127.0.0.1", path: "/" },
]);
const page = await ctx.newPage();
const errs = [];
page.on("console", (m) => {
  const t = m.text();
  if (/plugin|train|Failed|Error|pageKinds|import/i.test(t)) errs.push(t.slice(0, 220));
});
page.on("pageerror", (e) => errs.push(`pageerror:${e.message}`));
page.on("response", (r) => {
  if (r.url().includes("/api/plugins/") && r.url().includes("web.js")) {
    errs.push(`web.js ${r.status()} ${r.url()}`);
  }
});

await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle", timeout: 90000 }).catch(() =>
  page.goto("http://127.0.0.1:5173/")
);
await page.waitForTimeout(5000);

// Expand Plugins → Train studio, then click child Studio
await page.getByText("Train studio").first().click().catch(() => {});
await page.waitForTimeout(800);

const sidebarStudio = page.locator("aside, nav, [class*='Sidebar'], [class*='sidebar']").getByText(/^Studio$/);
console.log("sidebar Studio count", await sidebarStudio.count());
if ((await sidebarStudio.count()) > 0) {
  await sidebarStudio.first().click();
} else {
  // Directory tree often uses buttons
  const btns = page.getByRole("button", { name: /^Studio$/ });
  console.log("Studio buttons", await btns.count());
  if ((await btns.count()) > 0) await btns.last().click();
  else await page.getByText(/^Studio$/).last().click();
}

await page.waitForTimeout(5000);
await page.screenshot({ path: path.join(OUT, "train-debug-studio-click.png"), fullPage: true });

const body = await page.locator("body").innerText();
const checks = {
  adapters: /Adapters \/ LoRA|Enqueue job|Trainer backend/i.test(body),
  comingSoon: /COMING SOON|Unknown location|No content yet/i.test(body),
  autoresearch: /Autoresearch/i.test(body),
  trainStudioHeading: /Train studio/i.test(body),
};
console.log("checks", checks);
console.log("url", page.url());

const loaded = await page.evaluate(() => {
  const host = window.__GODMODE_HOST__;
  return {
    hasHost: Boolean(host),
    loadedIds: host?.webPluginRuntime?.loadedIds?.() ?? null,
  };
});
console.log("host", loaded);
console.log("errs", errs.slice(0, 20));

// Also try deep link
await page.goto("http://127.0.0.1:5173/?resource=page:train-studio", {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(4000);
await page.screenshot({ path: path.join(OUT, "train-debug-deeplink.png"), fullPage: true });
const body2 = await page.locator("body").innerText();
console.log("deeplink", {
  adapters: /Adapters \/ LoRA|Enqueue job/i.test(body2),
  comingSoon: /COMING SOON|Unknown location/i.test(body2),
  url: page.url(),
});

await browser.close();

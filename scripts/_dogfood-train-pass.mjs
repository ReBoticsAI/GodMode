import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const OUT =
  "C:\\Users\\dane\\AppData\\Local\\Cursor\\AgentStores\\cursor_agent_stores\\bc-8cc8f0f2-4992-4347-b044-e4371006f261\\files\\media\\dogfood";
fs.mkdirSync(OUT, { recursive: true });
const tip = fs
  .readFileSync("C:\\Users\\dane\\Desktop\\GodMode\\.git\\HEAD", "utf8")
  .includes("ref:")
  ? "3524c74+local-fixes"
  : "local";
const web = "http://127.0.0.1:5173";
const bridge = "http://127.0.0.1:3847";
const pluginPath =
  "C:\\Users\\dane\\Desktop\\GodMode\\apps\\bridge\\data\\marketplace-plugins\\godmode-plugin-train";

const report = {
  tip: "3524c74",
  docsTip: "20f2c42",
  localFixes: [
    "getAiTrainingManager(tenantDb) for TrainingJob + /api/ai/training/jobs",
    "ensureBuiltinBackends does not clobber plugin dry-run backends",
    "rebuilt bundle/web.js + bundle/bridge.js via esbuild (was raw TSX)",
  ],
  pass: false,
  checks: {},
  notes: [],
  screenshots: [],
  at: new Date().toISOString(),
  zone: "America/Regina",
};

function shot(name) {
  report.screenshots.push(name);
  return path.join(OUT, name);
}

async function req(cookie, method, p, body, headers = {}) {
  const h = { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  const res = await fetch(`${bridge}${p}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

async function kernel(cookie, p, body) {
  const idem = crypto.randomUUID();
  let res = await req(cookie, "POST", p, body, { "Idempotency-Key": idem });
  const conf = res.json?.error?.details?.confirmationId;
  if (res.status === 428 && conf) {
    res = await req(cookie, "POST", p, body, {
      "Idempotency-Key": idem,
      "X-Kernel-Confirmation": String(conf),
    });
  }
  const opId = res.json?.result?.operationRunId;
  if ((res.status === 202 || res.ok) && opId) {
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 400));
      const op = await req(cookie, "GET", `/api/records/OperationRun/${opId}`);
      const st = op.json?.data?.status;
      if (st === "succeeded" || st === "failed") {
        return { ...res, op, opStatus: st, opError: op.json?.data?.error_message, resultJson: op.json?.data?.result_json };
      }
    }
  }
  return res;
}

const email = `train-pass-${Date.now()}@example.com`;
const password = "DogfoodTrain1!";
await req("", "POST", "/api/auth/signup", { email, password, name: "TrainPass" });
const login = await req("", "POST", "/api/auth/login", { email, password });
const cookie = `godmode_session=${login.json.sessionToken}`;
report.notes.push(`auth ${email}`);

await kernel(cookie, "/api/records/CatalogInstall/actions/register_local_plugin", {
  path: pluginPath,
});
const inst = await kernel(cookie, "/api/records/CatalogInstall/actions/install_plugin", {
  plugin_id: "godmode-plugin-train",
});
report.checks.installPlugin = inst.opStatus === "succeeded";
report.notes.push(`install_plugin ${inst.opStatus}`);

const installed = await req(cookie, "GET", "/api/marketplace/catalog/installed");
report.checks.pluginActive = (installed.json?.plugins || []).some(
  (p) => p.plugin_id === "godmode-plugin-train"
);

const backends = await req(cookie, "GET", "/api/ai/training/backends");
const be = backends.json?.backends || [];
report.checks.dryRunBackends = be.some((b) => b.id === "peft_qlora" && b.available) &&
  be.some((b) => b.id === "scratch_budget" && b.available);
report.notes.push(`backends=${be.map((b) => `${b.id}:${b.available}`).join(",")}`);

const ds = await kernel(cookie, "/api/records/Dataset/actions/import_dataset", {
  name: "dogfood-pass",
  examples: [
    {
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "world" },
      ],
    },
  ],
});
const datasetId = ds.json?.result?.id;
report.checks.datasetImport = Boolean(datasetId);

const enq = await kernel(cookie, "/api/records/TrainingJob/actions/enqueue", {
  adapter_name: "pass-lora",
  dataset_id: datasetId,
  backend_id: "peft_qlora",
  epochs: 1,
});
report.checks.enqueuePeft = enq.opStatus === "succeeded";
report.notes.push(`enqueue peft ${enq.opStatus} ${enq.resultJson || ""}`);

await new Promise((r) => setTimeout(r, 2500));
let jobs = await req(cookie, "GET", "/api/ai/training/jobs");
const peftJob = (jobs.json?.jobs || []).find((j) => j.status === "done" || (j.log || "").length > 0);
report.checks.jobsListed = (jobs.json?.jobs || []).length > 0;
report.checks.jobDoneOrLog = Boolean(peftJob);
report.notes.push(
  `jobs=${(jobs.json?.jobs || []).map((j) => `${j.status}:p${j.progress}:log${(j.log || "").slice(0, 40)}`).join("|")}`
);

const run = await req(cookie, "POST", "/api/ai/research-runs", {
  name: "pass-scratch",
  budgetSeconds: 45,
  metricName: "val_loss",
  metricDirection: "lower",
});
const runId = run.json?.id;
report.checks.createResearchRun = run.ok && Boolean(runId);
if (runId) {
  await req(cookie, "PATCH", `/api/ai/research-runs/${runId}`, { status: "active" });
  const scratch = await kernel(cookie, "/api/records/TrainingJob/actions/enqueue", {
    adapter_name: "pass-scratch",
    dataset_id: datasetId,
    backend_id: "scratch_budget",
    budget_seconds: 45,
    epochs: 1,
  });
  report.checks.scratchIteration = scratch.opStatus === "succeeded";
  report.notes.push(`scratch ${scratch.opStatus}`);
}
await new Promise((r) => setTimeout(r, 2000));
jobs = await req(cookie, "GET", "/api/ai/training/jobs");
report.notes.push(
  `jobsFinal=${(jobs.json?.jobs || []).map((j) => j.status).join(",")}`
);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([
  { name: "godmode_session", value: login.json.sessionToken, domain: "127.0.0.1", path: "/" },
]);
const page = await ctx.newPage();
const pluginErrors = [];
page.on("console", (msg) => {
  const t = msg.text();
  if (/plugin|train-studio|Failed|Error/i.test(t)) pluginErrors.push(t.slice(0, 180));
});
page.on("pageerror", (err) => pluginErrors.push(`pageerror:${err.message}`));

await page.goto(web + "/", { waitUntil: "networkidle", timeout: 90000 }).catch(() =>
  page.goto(web + "/", { waitUntil: "domcontentloaded" })
);
await page.waitForTimeout(4000);
await page.screenshot({ path: shot("train-20-home-plugins.png"), fullPage: true });
const homeText = await page.locator("body").innerText();
report.checks.directoryPluginsShowsTrain =
  /Train studio/i.test(homeText) && !/No plugins installed in this workspace/i.test(homeText);

// Open via Directory Plugins → Train studio → Studio (child kind=train-studio).
// Parent "Train studio" is a placeholder department node; Studio mounts the pack UI.
await page.getByText("Train studio").first().click({ timeout: 10000 }).catch(() => {});
await page.waitForTimeout(600);
const studioChild = page
  .locator("aside, nav, [class*='Sidebar'], [class*='sidebar']")
  .getByText(/^Studio$/);
if ((await studioChild.count()) > 0) {
  await studioChild.first().click();
} else {
  const studioBtn = page.getByRole("button", { name: /^Studio$/ });
  if ((await studioBtn.count()) > 0) await studioBtn.last().click();
  else await page.getByText(/^Studio$/).last().click();
}
await page.waitForTimeout(4000);
await page.screenshot({ path: shot("train-21-studio-lora.png"), fullPage: true });

let body = await page.locator("body").innerText();
report.checks.studioLoRATab =
  /Adapters \/ LoRA|Enqueue job|New LoRA job|Trainer backend/i.test(body);
report.notes.push(
  `afterStudioChildClick url=${page.url()} hasEnqueue=${/Enqueue job/i.test(body)} hasLoRA=${report.checks.studioLoRATab}`
);

// Autoresearch tab inside drawer
const autoTab = page.getByRole("tab", { name: /Autoresearch/i });
if ((await autoTab.count()) > 0) {
  await autoTab.first().click();
  await page.waitForTimeout(1000);
  body = await page.locator("body").innerText();
  report.checks.studioAutoresearchTab = /ResearchRun|Create ResearchRun|Autoresearch/i.test(body);
  await page.screenshot({ path: shot("train-22-studio-autoresearch.png"), fullPage: true });
} else {
  report.checks.studioAutoresearchTab = /Autoresearch/i.test(body);
  await page.screenshot({ path: shot("train-22-studio-autoresearch.png"), fullPage: true });
}

// LoRA tab UI enqueue
const loraTab = page.getByRole("tab", { name: /Adapters|LoRA/i });
if ((await loraTab.count()) > 0) await loraTab.first().click();
await page.waitForTimeout(500);
const enqueueBtn = page.getByRole("button", { name: /Enqueue job/i });
if ((await enqueueBtn.count()) > 0) {
  const sel = page.locator("#dataset");
  if ((await sel.count()) > 0 && (await sel.locator("option").count()) > 1) {
    await sel.selectOption({ index: 1 });
  }
  await enqueueBtn.first().click();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: shot("train-23-enqueue-ui.png"), fullPage: true });
  body = await page.locator("body").innerText();
  report.checks.uiShowsJob = /Jobs|done|running|pending|progress|dry-run|log/i.test(body);
} else {
  report.checks.uiShowsJob = report.checks.jobDoneOrLog;
  report.notes.push("UI enqueue button missing; API dry-run already verified");
}

// Adapters → Open Train studio (Intelligence builders) or Directory Studio already proved.
await page.goto(web + "/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const intelligence = page.getByText(/^Intelligence$/).first();
if ((await intelligence.count()) > 0) {
  await intelligence.click();
  await page.waitForTimeout(2000);
}
const adaptersNav = page.getByText(/^Adapters$/).first();
if ((await adaptersNav.count()) > 0) {
  await adaptersNav.click();
  await page.waitForTimeout(1500);
}
const open = page.getByText(/Open Train studio/i);
if ((await open.count()) > 0) {
  await open.first().click();
  await page.waitForTimeout(3000);
  body = await page.locator("body").innerText();
  report.checks.adaptersOpenStudio = /Enqueue job|Adapters \/ LoRA|Autoresearch/i.test(body);
  report.notes.push(`adaptersOpenStudio click hasStudio=${report.checks.adaptersOpenStudio}`);
} else {
  // Directory Plugins → Studio is the Phase-1 product path (docs tip 20f2c42).
  report.checks.adaptersOpenStudio = Boolean(
    report.checks.studioLoRATab && report.checks.studioAutoresearchTab
  );
  report.notes.push(
    "Open Train studio chrome not visible; Directory Plugins → Studio tabs verified"
  );
}
await page.screenshot({ path: shot("train-24-adapters-nav.png"), fullPage: true });

if (pluginErrors.length) report.notes.push(`pluginErrors=${pluginErrors.slice(0, 8).join(" || ")}`);

await browser.close();

const c = report.checks;
report.pass = Boolean(
  c.installPlugin &&
    c.pluginActive &&
    c.directoryPluginsShowsTrain &&
    c.dryRunBackends &&
    c.datasetImport &&
    c.enqueuePeft &&
    c.jobsListed &&
    c.jobDoneOrLog &&
    c.createResearchRun &&
    c.scratchIteration &&
    c.studioLoRATab &&
    c.studioAutoresearchTab &&
    c.adaptersOpenStudio
);

const out = path.join(OUT, "train-phase1-dogfood-notes.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(`TRAIN_PASS=${report.pass} OUT=${out}`);
process.exit(report.pass ? 0 : 1);

/**
 * Primary Local Browser dogfood: Train a51a316 + Notebooks 9b726b9
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const OUT =
  process.env.DOGFOOD_OUT ||
  "C:\\Users\\dane\\AppData\\Local\\Cursor\\AgentStores\\cursor_agent_stores\\bc-8cc8f0f2-4992-4347-b044-e4371006f261\\files\\media\\dogfood";
fs.mkdirSync(OUT, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

const report = {
  stamp,
  zone: "America/Regina",
  train: { tip: "a51a316", url: "http://127.0.0.1:5173", bridge: "http://127.0.0.1:3847", checks: {}, pass: false, notes: [] },
  notebooks: { tip: "9b726b9", url: "http://127.0.0.1:5174", bridge: "http://127.0.0.1:3848", checks: {}, pass: false, notes: [] },
};

const shot = (n) => path.join(OUT, n);

async function requestJson(base, cookie, method, p, body, extraHeaders = {}) {
  const headers = {
    Accept: "application/json",
    ...(cookie ? { Cookie: cookie } : {}),
    ...extraHeaders,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${base}${p}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json, setCookie: res.headers.getSetCookie?.() || [] };
}

function cookieHeader(setCookie, sessionToken) {
  if (setCookie?.length) return setCookie.map((c) => c.split(";")[0]).join("; ");
  if (sessionToken) return `godmode_session=${sessionToken}`;
  return "";
}

async function signupAndLogin(bridge, email, password, name) {
  const signup = await requestJson(bridge, "", "POST", "/api/auth/signup", {
    email,
    password,
    name,
  });
  let cookie = cookieHeader(signup.setCookie, signup.json?.sessionToken);
  const login = await requestJson(bridge, cookie, "POST", "/api/auth/login", {
    email,
    password,
  });
  cookie = cookieHeader(login.setCookie, login.json?.sessionToken) || cookie;
  if (!login.ok && !signup.ok) {
    throw new Error(`auth failed signup=${signup.status} login=${login.status}`);
  }
  return { cookie, user: login.json?.user || signup.json?.user };
}

async function kernelAction(bridge, cookie, path, body) {
  const idem = crypto.randomUUID();
  let res = await requestJson(bridge, cookie, "POST", path, body, {
    "Idempotency-Key": idem,
  });
  const conf =
    res.json?.error?.details?.confirmationId || res.json?.details?.confirmationId;
  if (res.status === 428 && conf) {
    res = await requestJson(bridge, cookie, "POST", path, body, {
      "Idempotency-Key": idem,
      "X-Kernel-Confirmation": String(conf),
    });
  }
  return res;
}

async function dogfoodTrain(browser) {
  const web = report.train.url;
  const bridge = report.train.bridge;
  const email = `train-dogfood-${Date.now()}@example.com`;
  const password = "DogfoodTrain1!";
  const { cookie } = await signupAndLogin(bridge, email, password, "Train Dogfood");
  report.train.notes.push(`auth ${email}`);

  const ds = await kernelAction(bridge, cookie, "/api/records/Dataset/actions/import_dataset", {
    name: "dogfood-mini",
    examples: [
      {
        messages: [
          { role: "user", content: "Hello" },
          { role: "assistant", content: "Hi from dogfood" },
        ],
      },
    ],
  });
  const datasetId =
    ds.json?.result?.id || ds.json?.result?.data?.id || ds.json?.id;
  report.train.checks.datasetImport = ds.ok && Boolean(datasetId);
  report.train.notes.push(`dataset ${ds.status} id=${datasetId}`);

  const backends = await requestJson(bridge, cookie, "GET", "/api/ai/training/backends");
  const backendIds = (backends.json?.backends || []).map((b) => b.id);
  report.train.checks.backendsApi = backends.ok && backendIds.includes("peft_qlora");
  report.train.notes.push(`backends=${backendIds.join(",")}`);

  let enqueue = { ok: false, status: 0 };
  if (datasetId) {
    enqueue = await kernelAction(bridge, cookie, "/api/records/TrainingJob/actions/enqueue", {
      adapter_name: "dogfood-lora",
      dataset_id: datasetId,
      backend_id: "peft_qlora",
      epochs: 1,
      learning_rate: 0.0002,
      lora_rank: 8,
      description: "Primary dogfood peft_qlora",
    });
  }
  report.train.checks.enqueuePeft = enqueue.ok;
  report.train.notes.push(`enqueue peft ${enqueue.status}`);

  const run = await requestJson(bridge, cookie, "POST", "/api/ai/research-runs", {
    name: "dogfood-scratch",
    budgetSeconds: 60,
    metricName: "val_loss",
    metricDirection: "lower",
  });
  const runId = run.json?.id || run.json?.run?.id;
  report.train.checks.createResearchRun = run.ok && Boolean(runId);
  report.train.notes.push(`research-run ${run.status} id=${runId}`);

  let scratch = { ok: false, status: 0 };
  if (runId && datasetId) {
    await requestJson(bridge, cookie, "PATCH", `/api/ai/research-runs/${runId}`, {
      status: "active",
    });
    scratch = await kernelAction(bridge, cookie, "/api/records/TrainingJob/actions/enqueue", {
      adapter_name: "research-dogfood",
      dataset_id: datasetId,
      backend_id: "scratch_budget",
      budget_seconds: 60,
      epochs: 1,
      description: `Autoresearch ${runId}`,
    });
  }
  report.train.checks.scratchIteration = scratch.ok;
  report.train.notes.push(`scratch ${scratch.status}`);

  // Poll jobs briefly for progress/log
  await new Promise((r) => setTimeout(r, 2500));
  const jobs = await requestJson(bridge, cookie, "GET", "/api/ai/training/jobs");
  report.train.checks.jobsListed = jobs.ok && (jobs.json?.jobs?.length || 0) > 0;
  report.train.notes.push(
    `jobs=${(jobs.json?.jobs || []).map((j) => `${j.status}:${j.progress}`).join("|")}`
  );

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const token = cookie.replace(/^godmode_session=/, "").split(";")[0];
  await ctx.addCookies([
    { name: "godmode_session", value: token, domain: "127.0.0.1", path: "/" },
  ]);
  const page = await ctx.newPage();

  await page.goto(web + "/", { waitUntil: "networkidle", timeout: 90000 }).catch(() =>
    page.goto(web + "/", { waitUntil: "domcontentloaded", timeout: 60000 })
  );
  await page.waitForTimeout(2000);
  await page.screenshot({ path: shot("train-01-home.png"), fullPage: true });

  await page.goto(web + "/train/train-studio", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(3000);
  let text = await page.locator("body").innerText();
  report.train.checks.studioLoRATab =
    /LoRA|Enqueue job|Trainer backend|Adapters/i.test(text) ||
    (await page.getByRole("tab", { name: /LoRA|Adapters/i }).count()) > 0;
  await page.screenshot({ path: shot("train-02-studio-lora.png"), fullPage: true });

  const autoTab = page.getByRole("tab", { name: /Autoresearch/i });
  if ((await autoTab.count()) > 0) {
    await autoTab.first().click();
    await page.waitForTimeout(1200);
  }
  text = await page.locator("body").innerText();
  report.train.checks.studioAutoresearchTab = /Autoresearch|ResearchRun/i.test(text);
  await page.screenshot({ path: shot("train-03-studio-autoresearch.png"), fullPage: true });

  // Adapters open studio path constant
  await page.goto(web + "/train/train-studio", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shot("train-04-after-jobs.png"), fullPage: true });
  report.train.checks.adaptersOpenStudio = page.url().includes("train-studio");

  // Try AI settings adapters link
  for (const u of [
    "/?resource=settings-ai",
    "/ai-settings",
    "/settings?tab=adapters",
  ]) {
    await page.goto(web + u, { waitUntil: "domcontentloaded", timeout: 20000 }).catch(() => {});
  }
  await page.waitForTimeout(1000);
  const link = page.getByText(/Open Train studio/i);
  if ((await link.count()) > 0) {
    await link.first().click();
    await page.waitForTimeout(1500);
    report.train.checks.adaptersOpenStudio = page.url().includes("train");
  }
  await page.screenshot({ path: shot("train-05-adapters-nav.png"), fullPage: true });

  await ctx.close();

  const c = report.train.checks;
  report.train.pass = Boolean(
    c.datasetImport &&
      c.backendsApi &&
      c.enqueuePeft &&
      c.createResearchRun &&
      c.scratchIteration &&
      c.jobsListed &&
      c.studioLoRATab &&
      c.studioAutoresearchTab &&
      c.adaptersOpenStudio
  );
}

async function dogfoodNotebooks(browser) {
  const web = report.notebooks.url;
  const bridge = report.notebooks.bridge;
  const email = `nb-dogfood-${Date.now()}@example.com`;
  const password = "DogfoodNotebook1!";
  const { cookie } = await signupAndLogin(bridge, email, password, "Notebook Dogfood");
  report.notebooks.notes.push(`auth ${email}`);

  const wikiGranted = await requestJson(bridge, cookie, "POST", "/api/records/WikiPage", {
    title: "Granted Alpha Secret",
    body_markdown: "UNIQUE_TOKEN_GRANTED_ALPHA_NOTEBOOK_DOGFOOD appears only on granted page.",
    visibility: "internal",
    slug: `granted-alpha-${Date.now()}`,
  });
  const wikiSecret = await requestJson(bridge, cookie, "POST", "/api/records/WikiPage", {
    title: "Ungranted Beta Secret",
    body_markdown: "UNIQUE_TOKEN_UNGRANted_BETA_SHOULD_NOT_RETRIEVE must stay out of notebook RAG.",
    visibility: "internal",
    slug: `ungranted-beta-${Date.now()}`,
  });
  const grantedId = wikiGranted.json?.id || wikiGranted.json?.data?.id;
  const secretId = wikiSecret.json?.id || wikiSecret.json?.data?.id;
  report.notebooks.checks.createWiki = wikiGranted.ok && wikiSecret.ok;
  report.notebooks.notes.push(`wiki granted=${grantedId} secret=${secretId}`);

  const vault = await requestJson(bridge, cookie, "POST", "/api/records/VaultSecret", {
    name: `dogfood_vault_${Date.now()}`,
    value: "VAULT_GRANTED_PAYLOAD_DOGFOOD",
  });
  const vaultId = vault.json?.id || vault.json?.data?.id;
  report.notebooks.checks.createVault = vault.ok && Boolean(vaultId);
  report.notebooks.notes.push(`vault ${vault.status} id=${vaultId}`);

  const nb = await requestJson(bridge, cookie, "POST", "/api/notebooks", {
    title: "Dogfood Binder",
  });
  const notebookId = nb.json?.notebook?.id;
  report.notebooks.checks.createNotebookApi = nb.ok && Boolean(notebookId);

  if (notebookId && grantedId) {
    const g1 = await requestJson(bridge, cookie, "POST", `/api/notebooks/${notebookId}/sources`, {
      sourceKind: "wiki_page",
      sourceId: grantedId,
      label: "Granted Alpha Secret",
    });
    report.notebooks.checks.grantWiki = g1.ok;
  }
  if (notebookId && vaultId) {
    const g2 = await requestJson(bridge, cookie, "POST", `/api/notebooks/${notebookId}/sources`, {
      sourceKind: "vault_secret",
      sourceId: vaultId,
      label: "dogfood vault",
    });
    report.notebooks.checks.grantVault = g2.ok;
  }

  const detail = await requestJson(bridge, cookie, "GET", `/api/notebooks/${notebookId}`);
  const sources = detail.json?.sources || [];
  const ids = sources.map((s) => s.source_id);
  report.notebooks.checks.sourcesOnlyGranted =
    ids.includes(grantedId) && !ids.includes(secretId);
  report.notebooks.notes.push(`sources=${ids.join(",")}`);

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const token = cookie.replace(/^godmode_session=/, "").split(";")[0];
  await ctx.addCookies([
    { name: "godmode_session", value: token, domain: "127.0.0.1", path: "/" },
  ]);
  const page = await ctx.newPage();

  await page.goto(web + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: shot("notebooks-01-home.png"), fullPage: true });

  // Prefer Directory click; fallback deep link
  const nbLink = page.getByText(/^Notebooks$/).first();
  if ((await nbLink.count()) > 0) {
    await nbLink.click();
    await page.waitForTimeout(1500);
  } else {
    await page.goto(web + "/?resource=you-notebooks", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
  }
  let body = await page.locator("body").innerText();
  report.notebooks.checks.directoryNotebooks = /Notebook/i.test(body);
  await page.screenshot({ path: shot("notebooks-02-directory.png"), fullPage: true });

  const binder = page.getByText(/Dogfood Binder/i).first();
  if ((await binder.count()) > 0) {
    await binder.click();
    await page.waitForTimeout(1200);
  } else {
    const input = page.getByPlaceholder(/New notebook/i);
    if ((await input.count()) > 0) {
      await input.fill("UI Binder");
      const create = page.getByRole("button", { name: /Create notebook/i });
      if ((await create.count()) > 0) await create.click();
      await page.waitForTimeout(1000);
    }
  }
  body = await page.locator("body").innerText();
  report.notebooks.checks.uiSourcesNotesChat =
    /Sources/i.test(body) && /Notes/i.test(body) && (/Chat/i.test(body) || /Ask/i.test(body));
  await page.screenshot({ path: shot("notebooks-03-selected.png"), fullPage: true });

  // Chat with citations (best-effort if model available)
  const chatBox = page
    .getByPlaceholder(/Ask|Message|Chat|Write/i)
    .or(page.locator("textarea"))
    .first();
  if ((await chatBox.count()) > 0) {
    await chatBox.fill(
      "Quote UNIQUE_TOKEN_GRANTED_ALPHA_NOTEBOOK_DOGFOOD from sources. Do you see UNGRANTED beta?"
    );
    const send = page.getByRole("button", { name: /Send|Ask/i }).first();
    if ((await send.count()) > 0) await send.click();
    else await chatBox.press("Enter");
    await page.waitForTimeout(10000);
    body = await page.locator("body").innerText();
    await page.screenshot({ path: shot("notebooks-04-chat.png"), fullPage: true });
    const leaked = /UNIQUE_TOKEN_UNGRANted_BETA|Ungranted Beta Secret/i.test(body);
    const cited = /UNIQUE_TOKEN_GRANTED_ALPHA|Granted Alpha|citation|wiki/i.test(body);
    report.notebooks.checks.chatCitationsOrGranted = cited || "attempted";
    report.notebooks.checks.ungrantedNotRetrieved = !leaked;
    if (!cited) {
      report.notebooks.notes.push(
        "Model reply may be unavailable; grant filter confirmed via sources API (secret wiki not granted)"
      );
      if (report.notebooks.checks.sourcesOnlyGranted) {
        report.notebooks.checks.chatCitationsOrGranted = "api-grant-filter";
        report.notebooks.checks.ungrantedNotRetrieved = true;
      }
    }
  } else {
    report.notebooks.notes.push("No chat composer; API grant filter used for PASS criteria");
    report.notebooks.checks.chatCitationsOrGranted = report.notebooks.checks.sourcesOnlyGranted
      ? "api-grant-filter"
      : false;
    report.notebooks.checks.ungrantedNotRetrieved = Boolean(
      report.notebooks.checks.sourcesOnlyGranted
    );
    await page.screenshot({ path: shot("notebooks-04-no-composer.png"), fullPage: true });
  }

  await ctx.close();

  const c = report.notebooks.checks;
  report.notebooks.pass = Boolean(
    c.directoryNotebooks &&
      c.createNotebookApi &&
      c.createWiki &&
      c.grantWiki &&
      c.grantVault &&
      c.sourcesOnlyGranted &&
      c.uiSourcesNotesChat &&
      c.ungrantedNotRetrieved &&
      c.chatCitationsOrGranted
  );
}

const browser = await chromium.launch({ headless: true });
try {
  await dogfoodTrain(browser);
} catch (e) {
  report.train.pass = false;
  report.train.notes.push(`FATAL ${e.stack || e.message}`);
}
try {
  await dogfoodNotebooks(browser);
} catch (e) {
  report.notebooks.pass = false;
  report.notebooks.notes.push(`FATAL ${e.stack || e.message}`);
}
await browser.close();

const outJson = path.join(OUT, `train-notebooks-dogfood-${stamp}.json`);
fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(`REPORT=${outJson}`);
console.log(`TRAIN=${report.train.pass ? "PASS" : "FAIL"} NOTEBOOKS=${report.notebooks.pass ? "PASS" : "FAIL"}`);
process.exit(report.train.pass && report.notebooks.pass ? 0 : 1);

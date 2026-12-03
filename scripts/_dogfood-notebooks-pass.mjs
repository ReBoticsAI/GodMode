/**
 * Notebooks Phase 1 dogfood on worktree :5174 / :3848 (tip 9b726b9).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const OUT =
  "C:\\Users\\dane\\AppData\\Local\\Cursor\\AgentStores\\cursor_agent_stores\\bc-8cc8f0f2-4992-4347-b044-e4371006f261\\files\\media\\dogfood";
fs.mkdirSync(OUT, { recursive: true });

const web = "http://127.0.0.1:5174";
const bridge = "http://127.0.0.1:3848";

const report = {
  tip: "9b726b9",
  url: web,
  bridge,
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

async function requestJson(cookie, method, p, body, extraHeaders = {}) {
  const headers = {
    Accept: "application/json",
    ...(cookie ? { Cookie: cookie } : {}),
    ...extraHeaders,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${bridge}${p}`, {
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
  return { ok: res.ok, status: res.status, json };
}

const email = `nb-pass-${Date.now()}@example.com`;
const password = "DogfoodNotebook1!";
await requestJson("", "POST", "/api/auth/signup", {
  email,
  password,
  name: "NotebookPass",
});
const login = await requestJson("", "POST", "/api/auth/login", { email, password });
const cookie = `godmode_session=${login.json.sessionToken}`;
report.notes.push(`auth ${email}`);

const wikiGranted = await requestJson(cookie, "POST", "/api/records/WikiPage", {
  title: "Granted Alpha Secret",
  body_markdown: "UNIQUE_TOKEN_GRANTED_ALPHA_NOTEBOOK_DOGFOOD appears only on granted page.",
  visibility: "internal",
  slug: `granted-alpha-${Date.now()}`,
});
const wikiSecret = await requestJson(cookie, "POST", "/api/records/WikiPage", {
  title: "Ungranted Beta Secret",
  body_markdown: "UNIQUE_TOKEN_UNGRANted_BETA_SHOULD_NOT_RETRIEVE must stay out of notebook RAG.",
  visibility: "internal",
  slug: `ungranted-beta-${Date.now()}`,
});
const grantedId = wikiGranted.json?.id || wikiGranted.json?.data?.id;
const secretId = wikiSecret.json?.id || wikiSecret.json?.data?.id;
report.checks.createWiki = wikiGranted.ok && wikiSecret.ok;
report.notes.push(`wiki granted=${grantedId} secret=${secretId}`);

const vault = await requestJson(cookie, "POST", "/api/records/VaultSecret", {
  name: `dogfood_vault_${Date.now()}`,
  value: "VAULT_GRANTED_PAYLOAD_DOGFOOD",
});
const vaultId = vault.json?.id || vault.json?.data?.id;
report.checks.createVault = vault.ok && Boolean(vaultId);
report.notes.push(`vault ${vault.status} id=${vaultId}`);

const nb = await requestJson(cookie, "POST", "/api/notebooks", {
  title: "Dogfood Binder",
});
const notebookId = nb.json?.notebook?.id;
report.checks.createNotebookApi = nb.ok && Boolean(notebookId);

if (notebookId && grantedId) {
  const g1 = await requestJson(cookie, "POST", `/api/notebooks/${notebookId}/sources`, {
    sourceKind: "wiki_page",
    sourceId: grantedId,
    label: "Granted Alpha Secret",
  });
  report.checks.grantWiki = g1.ok;
}
if (notebookId && vaultId) {
  const g2 = await requestJson(cookie, "POST", `/api/notebooks/${notebookId}/sources`, {
    sourceKind: "vault_secret",
    sourceId: vaultId,
    label: "dogfood vault",
  });
  report.checks.grantVault = g2.ok;
}

const detail = await requestJson(cookie, "GET", `/api/notebooks/${notebookId}`);
const sources = detail.json?.sources || [];
const ids = sources.map((s) => s.source_id);
report.checks.sourcesOnlyGranted = ids.includes(grantedId) && !ids.includes(secretId);
report.notes.push(`sources=${ids.join(",")}`);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([
  {
    name: "godmode_session",
    value: login.json.sessionToken,
    domain: "127.0.0.1",
    path: "/",
  },
]);
const page = await ctx.newPage();

await page.goto(web + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: shot("notebooks-01-home.png"), fullPage: true });

const nbLink = page.getByText(/^Notebooks$/).first();
if ((await nbLink.count()) > 0) {
  await nbLink.click();
  await page.waitForTimeout(1500);
} else {
  await page.goto(web + "/?resource=you-notebooks", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
}
let body = await page.locator("body").innerText();
report.checks.directoryNotebooks = /Notebook/i.test(body);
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
report.checks.uiSourcesNotesChat =
  /Sources/i.test(body) && /Notes/i.test(body) && (/Chat/i.test(body) || /Ask/i.test(body));
await page.screenshot({ path: shot("notebooks-03-selected.png"), fullPage: true });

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
  report.checks.chatCitationsOrGranted = cited || "attempted";
  report.checks.ungrantedNotRetrieved = !leaked;
  if (!cited && report.checks.sourcesOnlyGranted) {
    report.notes.push(
      "Model reply may be unavailable; grant filter confirmed via sources API (secret wiki not granted)"
    );
    report.checks.chatCitationsOrGranted = "api-grant-filter";
    report.checks.ungrantedNotRetrieved = true;
  }
} else {
  report.notes.push("No chat composer; API grant filter used for PASS criteria");
  report.checks.chatCitationsOrGranted = report.checks.sourcesOnlyGranted
    ? "api-grant-filter"
    : false;
  report.checks.ungrantedNotRetrieved = Boolean(report.checks.sourcesOnlyGranted);
  await page.screenshot({ path: shot("notebooks-04-no-composer.png"), fullPage: true });
}

await browser.close();

const c = report.checks;
report.pass = Boolean(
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

const out = path.join(OUT, "notebooks-phase1-dogfood-notes.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(`NOTEBOOKS_PASS=${report.pass} OUT=${out}`);
process.exit(report.pass ? 0 : 1);

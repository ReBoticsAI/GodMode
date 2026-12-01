#!/usr/bin/env node
/**
 * Operator probe: godmode.software / Pages / SaaS app host matrix.
 * Read-only HTTP + DNS. Exit 0 always when probes complete; prints PASS/FAIL
 * lines so cutover can be verified without guessing.
 *
 * Usage: node deploy/scripts/check-godmode-software-hosts.mjs
 */
import { lookup } from "node:dns/promises";

const HOSTS = [
  {
    id: "apex",
    origin: "https://godmode.software",
    expectApi: "bridge-or-spa",
  },
  {
    id: "www",
    origin: "https://www.godmode.software",
    expectApi: "bridge-or-spa",
  },
  {
    id: "pages",
    origin: "https://godmode-www.pages.dev",
    expectApi: "spa",
  },
  {
    id: "app",
    origin: "https://app.godmode.software",
    expectApi: "bridge",
  },
];

function classifyBody(contentType, text) {
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("application/json")) {
    try {
      const j = JSON.parse(text);
      if (j && typeof j === "object" && ("ok" in j || "saas" in j || "hub" in j)) {
        return { kind: "bridge", json: j };
      }
    } catch {
      /* fall through */
    }
    return { kind: "json-other" };
  }
  if (ct.includes("text/html") || /^\s*</.test(text)) return { kind: "spa" };
  return { kind: "other" };
}

async function probe(host) {
  const healthUrl = `${host.origin}/api/health`;
  const homeUrl = `${host.origin}/`;
  const out = {
    id: host.id,
    origin: host.origin,
    dns: null,
    homeStatus: null,
    homeAsset: null,
    apiStatus: null,
    apiKind: null,
    apiSnippet: null,
    server: null,
    ok: false,
    notes: [],
  };

  try {
    const hostname = new URL(host.origin).hostname;
    const records = await lookup(hostname, { all: true });
    out.dns = records.map((r) => r.address);
  } catch (err) {
    out.notes.push(`dns: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const home = await fetch(homeUrl, { redirect: "follow" });
    out.homeStatus = home.status;
    out.server = home.headers.get("server");
    const html = await home.text();
    const m = html.match(/\/assets\/(index-[A-Za-z0-9_-]+\.js)/);
    out.homeAsset = m ? m[1] : null;
  } catch (err) {
    out.notes.push(`home: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const api = await fetch(healthUrl, { redirect: "follow" });
    out.apiStatus = api.status;
    const text = await api.text();
    const classified = classifyBody(api.headers.get("content-type"), text);
    out.apiKind = classified.kind;
    if (classified.kind === "bridge") {
      out.apiSnippet = {
        ok: classified.json.ok,
        saas: classified.json.saas,
        deploymentMode: classified.json.deploymentMode,
        installationSurface: classified.json.installationSurface,
      };
    } else {
      out.apiSnippet = text.slice(0, 80).replace(/\s+/g, " ");
    }
  } catch (err) {
    out.notes.push(`api: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (host.expectApi === "bridge") {
    out.ok = out.apiKind === "bridge";
    if (!out.ok) out.notes.push("expected Bridge JSON on /api/health");
  } else if (host.expectApi === "spa") {
    out.ok = out.apiKind === "spa" || out.apiKind === "bridge";
    if (out.apiKind === "bridge") {
      out.notes.push("Pages host unexpectedly serves Bridge (unusual)");
    }
  } else {
    // apex/www: pass either state; annotate which era we are in
    out.ok = out.apiKind === "bridge" || out.apiKind === "spa";
    if (out.apiKind === "spa") {
      out.notes.push(
        "apex still SPA-only (Pages). Chat shell needs Bridge; run apex cutover."
      );
    } else if (out.apiKind === "bridge") {
      out.notes.push("apex serves Bridge (post-cutover target state).");
    }
  }

  return out;
}

const results = [];
for (const host of HOSTS) {
  results.push(await probe(host));
}

const assets = new Set(results.map((r) => r.homeAsset).filter(Boolean));
console.log("godmode.software host matrix\n");
for (const r of results) {
  const flag = r.ok ? "PASS" : "FAIL";
  console.log(
    `${flag}  ${r.id.padEnd(5)}  ${r.origin}\n` +
      `      dns=${(r.dns || []).join(",") || "?"}\n` +
      `      home=${r.homeStatus} asset=${r.homeAsset || "?"}\n` +
      `      api=${r.apiStatus} kind=${r.apiKind} server=${r.server || "?"}\n` +
      `      health=${JSON.stringify(r.apiSnippet)}\n` +
      (r.notes.length ? `      notes: ${r.notes.join("; ")}\n` : "")
  );
}

if (assets.size === 1) {
  console.log(`Shared web asset across probed hosts: ${[...assets][0]}`);
} else if (assets.size > 1) {
  console.log(`Divergent web assets: ${[...assets].join(", ")}`);
}

const apex = results.find((r) => r.id === "apex");
const app = results.find((r) => r.id === "app");
if (apex?.apiKind === "spa" && app?.apiKind === "bridge") {
  console.log(
    "\nInterpretation: Cloudflare Pages still owns apex; SaaS VPS owns app."
  );
  console.log("See deploy/godmode-software-apex.md for cutover.");
} else if (apex?.apiKind === "bridge" && app?.apiKind === "bridge") {
  console.log(
    "\nInterpretation: apex and app both reach Bridge (chat-shell ready topology)."
  );
}

const failed = results.filter((r) => !r.ok);
process.exitCode = failed.length ? 1 : 0;

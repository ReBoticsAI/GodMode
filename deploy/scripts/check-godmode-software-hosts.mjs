#!/usr/bin/env node
/**
 * Operator probe: godmode.software / Pages / SaaS app host matrix.
 * Read-only HTTP + DNS. Prints PASS/FAIL per host; exit 1 if any host fails
 * its expectation. Also fingerprints the Vite index asset as chat-first vs
 * pre-chat (Graph/marketing era).
 *
 * Usage:
 *   node deploy/scripts/check-godmode-software-hosts.mjs
 *   node deploy/scripts/check-godmode-software-hosts.mjs --require-app-shell
 */
import { lookup } from "node:dns/promises";

const requireAppShell = process.argv.includes("--require-app-shell");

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

/** Strings that survive minify and mark the chat-first web build. */
const CHAT_FIRST_MARKERS = [
  "site:overview",
  "site:features:wiki",
  "GodMode Inference - Auto",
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

function classifyShell(jsText) {
  if (!jsText) return "unknown";
  for (const marker of CHAT_FIRST_MARKERS) {
    if (jsText.includes(marker)) return "chat-first";
  }
  return "pre-chat";
}

async function fingerprintAsset(origin, assetName) {
  if (!assetName) return { shell: "unknown", matched: null };
  try {
    const res = await fetch(`${origin}/assets/${assetName}`, {
      redirect: "follow",
    });
    if (!res.ok) {
      return { shell: "unknown", matched: null, note: `asset HTTP ${res.status}` };
    }
    const text = await res.text();
    const matched = CHAT_FIRST_MARKERS.find((m) => text.includes(m)) || null;
    return { shell: classifyShell(text), matched };
  } catch (err) {
    return {
      shell: "unknown",
      matched: null,
      note: err instanceof Error ? err.message : String(err),
    };
  }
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
    shell: "unknown",
    shellMarker: null,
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

  if (out.homeAsset) {
    const fp = await fingerprintAsset(host.origin, out.homeAsset);
    out.shell = fp.shell;
    out.shellMarker = fp.matched;
    if (fp.note) out.notes.push(`shell: ${fp.note}`);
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
        "apex still SPA-only (Pages). Chat shell needs Bridge; run apex cutover after Slice 2."
      );
    } else if (out.apiKind === "bridge") {
      out.notes.push("apex serves Bridge (post-cutover target state).");
    }
  }

  if (host.id === "app" && requireAppShell) {
    if (out.shell !== "chat-first") {
      out.ok = false;
      out.notes.push(
        "--require-app-shell: expected chat-first fingerprint on app (Slice 2)"
      );
    }
  }

  if (out.shell === "chat-first" && out.apiKind === "spa") {
    out.notes.push(
      "chat-first SPA without Bridge (unsafe on Pages-owned apex)"
    );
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
      `      home=${r.homeStatus} asset=${r.homeAsset || "?"} shell=${r.shell}` +
      (r.shellMarker ? ` marker=${r.shellMarker}` : "") +
      `\n` +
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
  if (app?.shell === "chat-first") {
    console.log(
      "Slice 2 looks done on app (chat-first + Bridge). Apex cutover is Slice 3."
    );
    console.log("See deploy/godmode-software-apex.md (needs approved DNS).");
  } else {
    console.log(
      "Slice 2 next: promote chat-first image to app (no DNS)."
    );
    console.log("See deploy/godmode-software-saas-promote.md.");
  }
} else if (apex?.apiKind === "bridge" && app?.apiKind === "bridge") {
  console.log(
    "\nInterpretation: apex and app both reach Bridge (chat-shell ready topology)."
  );
  if (apex?.shell === "chat-first" && app?.shell === "chat-first") {
    console.log("Shell fingerprint chat-first on apex and app.");
  }
}

const failed = results.filter((r) => !r.ok);
process.exitCode = failed.length ? 1 : 0;

#!/usr/bin/env node
/**
 * Idempotent demo workspace seed for README screenshots and local exploration.
 *
 * Prerequisites:
 *   - Bridge running (npm run dev) at BRIDGE_URL
 *   - Fresh signup or existing demo account
 *
 * Usage:
 *   node scripts/seed-readme-demo.mjs
 *
 * Env:
 *   BRIDGE_URL=http://localhost:3847
 *   DEMO_EMAIL=demo@godmode.local
 *   DEMO_PASSWORD=your-demo-password   (required)
 *   DEMO_NAME=Demo
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BRIDGE = process.env.BRIDGE_URL || "http://localhost:3847";
const EMAIL = (process.env.DEMO_EMAIL || "readme-demo@godmode.local").trim().toLowerCase();
const PASSWORD = process.env.DEMO_PASSWORD?.trim();
const NAME = process.env.DEMO_NAME || "Demo";

if (!PASSWORD) {
  console.error("DEMO_PASSWORD is required (no default). Example:");
  console.error("  DEMO_PASSWORD=your-secret node scripts/seed-readme-demo.mjs");
  process.exit(1);
}

let sessionCookie = "";
let currentUserId = "";

async function request(method, apiPath, body) {
  const res = await fetch(`${BRIDGE}${apiPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
    },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const rawSetCookie = res.headers.get("set-cookie");
  if (rawSetCookie) {
    sessionCookie = rawSetCookie.split(";")[0];
  }
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const raw = json?.error ?? json?.message ?? json?.raw ?? text ?? res.statusText;
    const msg = typeof raw === "string" ? raw : JSON.stringify(raw);
    throw new Error(`${method} ${apiPath} → ${res.status}: ${msg}`);
  }
  if (json?.sessionToken && !sessionCookie) {
    sessionCookie = `godmode_session=${json.sessionToken}`;
  }
  return json;
}

async function recordExists(objectType, field, value, agentId) {
  try {
    const suffix = agentId ? `&agentId=${encodeURIComponent(agentId)}` : "";
    const page = await request("GET", `/api/records/${objectType}?limit=500${suffix}`);
    const rows = Array.isArray(page) ? page : page?.records ?? [];
    return rows.some(
      (row) => String(row?.data?.[field] ?? row?.[field] ?? "") === String(value)
    );
  } catch {
    return false;
  }
}

async function ensureAuth() {
  try {
    const session = await request("POST", "/api/auth/login", { email: EMAIL, password: PASSWORD });
    currentUserId = session?.user?.id ?? "";
    console.log("Logged in as", EMAIL);
    return;
  } catch (loginErr) {
    try {
      const session = await request("POST", "/api/auth/signup", {
        email: EMAIL,
        password: PASSWORD,
        name: NAME,
      });
      currentUserId = session?.user?.id ?? "";
      console.log("Signed up as", EMAIL);
    } catch (signupErr) {
      if (String(signupErr.message).includes("409")) {
        throw new Error(
          `Account ${EMAIL} exists but login failed — set DEMO_PASSWORD to the correct password`
        );
      }
      throw signupErr;
    }
  }
}

async function seedStructure() {
  const nodes = [
    { id: "work", parentId: null, label: "Work", icon: "briefcase", kind: "placeholder" },
    { id: "projects", parentId: "work", label: "Projects", icon: "folder-kanban", kind: "placeholder" },
    { id: "dashboard", parentId: "work-projects", label: "Dashboard", icon: "layout-dashboard", kind: "dashboard" },
    { id: "research", parentId: "work-projects", label: "Research", icon: "search", kind: "placeholder" },
    { id: "life", parentId: null, label: "Life", icon: "heart", kind: "placeholder" },
    { id: "personal", parentId: "life", label: "Personal", icon: "user", kind: "placeholder" },
    { id: "goals", parentId: "life-personal", label: "Goals", icon: "target", kind: "placeholder" },
  ];
  for (const n of nodes) {
    try {
      await request("POST", "/api/records/StructureNode", {
        id: n.id,
        parent_id: n.parentId,
        label: n.label,
        icon: n.icon,
        kind: n.kind,
        segment: n.id,
      });
      console.log("  structure:", n.label);
    } catch (err) {
      if (String(err.message).includes("409")) {
        console.log("  structure (exists):", n.label);
      } else {
        console.log("  structure (skipped):", n.label, "-", err.message.split("\n")[0]);
      }
    }
  }
}

async function seedAgent() {
  try {
    if (await recordExists("Agent", "name", "Research Agent")) {
      console.log("  agent (exists): Research Agent");
      return;
    }
    const agent = await request("POST", "/api/records/Agent", {
      name: "Research Agent",
      description: "Specialist for research tasks under Work.",
      parent_id: "intelligence",
      icon: "search",
    });
    console.log("  agent:", agent.name || agent.id);
  } catch (err) {
    if (String(err.message).includes("409") || String(err.message).includes("already")) {
      console.log("  agent (exists): Research Agent");
    } else {
      console.log("  agent (skipped):", err.message);
    }
  }
}

async function seedTasks() {
  const dueIn = (days) => {
    const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return date.toISOString().replace("T", " ").slice(0, 19);
  };
  const cards = [
    {
      column_id: "backlog",
      title: "Draft Q3 roadmap",
      description: "Outline priorities for the next quarter.",
      priority: 1,
      due_at: dueIn(1),
      tags_json: JSON.stringify(["planning"]),
    },
    {
      column_id: "in_progress",
      title: "Review wiki onboarding",
      description: "Update welcome article links.",
      priority: 2,
      status: "working",
      due_at: dueIn(3),
      tags_json: JSON.stringify(["docs"]),
    },
    {
      column_id: "done",
      title: "Set up local dev environment",
      description: "Clone repo, npm install, npm run dev.",
      priority: 3,
      tags_json: JSON.stringify(["setup"]),
    },
    {
      column_id: "backlog",
      title: "Automate weekly summary",
      description: "Intelligence should compile calendar + tasks each Friday.",
      priority: 1,
      due_at: dueIn(7),
      tags_json: JSON.stringify(["auto", "automation"]),
      prompt: "Every Friday, summarize my open tasks and calendar events into a wiki note.",
    },
  ];
  for (const c of cards) {
    try {
      if (await recordExists("TaskCard", "title", c.title)) {
        console.log("  task (exists):", c.title);
        continue;
      }
      await request("POST", "/api/records/TaskCard", c);
      console.log("  task:", c.title);
    } catch (err) {
      console.log("  task (skipped):", c.title, "-", err.message);
    }
  }
}

async function seedWiki() {
  try {
    if (await recordExists("WikiPage", "slug", "getting-started")) {
      console.log("  wiki (exists): Getting started with GodMode");
      return;
    }
    await request("POST", "/api/records/WikiPage", {
      title: "Getting started with GodMode",
      slug: "getting-started",
      space: "guides",
      body_markdown: [
        "# Getting started",
        "",
        "GodMode is your personal operating system. Use **Intelligence** in the Chat panel to:",
        "",
        "- Create departments and pages",
        "- Manage tasks and calendar events",
        "- Build wiki knowledge over time",
        "",
        "Your **Digital You** agent holds personal preferences and tone.",
      ].join("\n"),
    });
    console.log("  wiki: Getting started with GodMode");
  } catch (err) {
    console.log("  wiki (skipped):", err.message);
  }
}

async function seedCalendar() {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);
  const events = [
    {
      title: "Team sync",
      start_at: tomorrow.toISOString().slice(0, 10) + "T10:00:00",
      end_at: tomorrow.toISOString().slice(0, 10) + "T10:30:00",
    },
    {
      title: "Focus block",
      start_at: tomorrow.toISOString().slice(0, 10) + "T14:00:00",
      end_at: tomorrow.toISOString().slice(0, 10) + "T16:00:00",
    },
  ];
  for (const e of events) {
    try {
      if (await recordExists("CalendarEvent", "title", e.title)) {
        console.log("  calendar (exists):", e.title);
        continue;
      }
      await request("POST", "/api/records/CalendarEvent", e);
      console.log("  calendar:", e.title);
    } catch (err) {
      console.log("  calendar (skipped):", e.title, "-", err.message);
    }
  }
}

async function seedSupport() {
  try {
    if (await recordExists("SupportTicket", "subject", "Question about Memory and Reflection")) {
      console.log("  support (exists): sample ticket");
      return;
    }
    await request("POST", "/api/records/SupportTicket", {
      subject: "Question about Memory and Reflection",
      body: "How do I review proposals from the Reflection engine before they merge into Memory?",
      category: "how-to",
    });
    console.log("  support: sample ticket");
  } catch (err) {
    console.log("  support (skipped):", err.message);
  }
}

async function seedMemories() {
  const memories = [
    "Prefer concise bullet summaries in chat replies.",
    "Primary work area is the Work department; Life holds personal goals.",
    "Use wiki space 'guides' for onboarding documentation.",
  ];
  for (const text of memories) {
    try {
      if (await recordExists("Memory", "text", text)) {
        console.log("  memory (exists):", text.slice(0, 40) + "…");
        continue;
      }
      await request("POST", "/api/records/Memory", { text, scope: "global" });
      console.log("  memory:", text.slice(0, 40) + "…");
    } catch (err) {
      console.log("  memory (skipped):", err.message);
    }
  }
}

async function seedPersonaKnowledge() {
  if (!currentUserId) {
    console.log("  persona (skipped): no user id");
    return;
  }
  const agentId = `user-${currentUserId}`;
  const memories = [
    "Summaries should stay short and action-oriented.",
    "Prefer calendar blocks in the afternoon for focused work.",
    "Keep client updates factual, warm, and free of filler.",
  ];
  for (const text of memories) {
    try {
      if (await recordExists("Memory", "text", text, agentId)) {
        console.log("  persona memory (exists):", text.slice(0, 34) + "…");
        continue;
      }
      await request("POST", `/api/records/Memory?agentId=${encodeURIComponent(agentId)}`, {
        text,
        scope: "global",
        status: "active",
      });
      console.log("  persona memory:", text.slice(0, 34) + "…");
    } catch (err) {
      console.log("  persona memory (skipped):", err.message);
    }
  }

  const rules = [
    {
      description: "Concise weekly updates",
      body: "Keep status updates to three bullets: shipped, next, blocked.",
    },
    {
      description: "Confirm destructive changes",
      body: "Ask before deleting records, pages, or calendar events.",
    },
  ];
  for (const rule of rules) {
    try {
      if (await recordExists("Rule", "description", rule.description, agentId)) {
        console.log("  persona rule (exists):", rule.description);
        continue;
      }
      await request("POST", `/api/records/Rule?agentId=${encodeURIComponent(agentId)}`, {
        ...rule,
        status: "active",
        enabled: true,
      });
      console.log("  persona rule:", rule.description);
    } catch (err) {
      console.log("  persona rule (skipped):", err.message);
    }
  }

  const skills = [
    {
      name: "Weekly review",
      description: "Compile open tasks and calendar events into a weekly note.",
      body: "1. List open tasks.\n2. List next week's events.\n3. Write a short summary with blockers.",
    },
    {
      name: "Inbox triage",
      description: "Sort new messages into reply now, delegate, or archive.",
      body: "1. Classify each message.\n2. Draft replies for reply-now items.\n3. Summarize the rest.",
    },
  ];
  for (const skill of skills) {
    try {
      if (await recordExists("Skill", "name", skill.name, agentId)) {
        console.log("  persona skill (exists):", skill.name);
        continue;
      }
      await request("POST", `/api/records/Skill?agentId=${encodeURIComponent(agentId)}`, {
        ...skill,
        status: "active",
        enabled: true,
      });
      console.log("  persona skill:", skill.name);
    } catch (err) {
      console.log("  persona skill (skipped):", err.message);
    }
  }

  try {
    if (await recordExists("Artifact", "name", "Launch checklist", agentId)) {
      console.log("  persona artifact (exists): Launch checklist");
    } else {
      await request("POST", `/api/records/Artifact?agentId=${encodeURIComponent(agentId)}`, {
        name: "Launch checklist",
        kind: "note",
        content: "Dashboard, tasks, calendar, wiki, notebooks, and agents verified.",
      });
      console.log("  persona artifact: Launch checklist");
    }
  } catch (err) {
    console.log("  persona artifact (skipped):", err.message);
  }

  try {
    if (await recordExists("Workflow", "name", "Weekly review", agentId)) {
      console.log("  persona workflow (exists): Weekly review");
      return;
    }
    await request("POST", `/api/records/Workflow?agentId=${encodeURIComponent(agentId)}`, {
      name: "Weekly review",
      enabled: true,
      config_json: {
        nodes: [
          { id: "start", type: "trigger", label: "Friday 4pm" },
          { id: "collect", type: "skill", label: "Weekly review" },
          { id: "write", type: "tool", label: "Write wiki note" },
        ],
        edges: [
          { source: "start", target: "collect" },
          { source: "collect", target: "write" },
        ],
        triggers: [{ kind: "schedule", cron: "0 16 * * 5" }],
      },
    });
    console.log("  persona workflow: Weekly review");
  } catch (err) {
    console.log("  persona workflow (skipped):", err.message);
  }
}

async function main() {
  console.log("Seeding demo workspace via", BRIDGE);
  await ensureAuth();
  console.log("Structure:");
  await seedStructure();
  console.log("Agents:");
  await seedAgent();
  console.log("Tasks:");
  await seedTasks();
  console.log("Wiki:");
  await seedWiki();
  console.log("Calendar:");
  await seedCalendar();
  console.log("Support:");
  await seedSupport();
  console.log("Memories:");
  await seedMemories();
  console.log("Persona knowledge:");
  await seedPersonaKnowledge();
  console.log("Done. Log in at http://localhost:5173 as", EMAIL);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});



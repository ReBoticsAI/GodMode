/**
 * Feature image capture manifest.
 *
 * Each target maps one committed image in `docs/assets/features` to a route and
 * an optional interaction recipe. Keep names identical to the image basename.
 */
export const TARGETS = [
  { name: "home-hub", route: "/home", ready: ["Draft Q3 roadmap", "Team sync"] },
  { name: "chat-panel", route: "/home", closeDrawer: true },
  { name: "intelligence", route: "/home", clickText: ["Intelligence"], readyBefore: ["Digital Demo"] },
  {
    name: "agent-mode",
    route: "/home",
    closeDrawer: true,
    type: "Create a task to review the launch checklist for tomorrow.",
  },
  {
    name: "ask-mode",
    route: "/home",
    closeDrawer: true,
    type: "What does the Systems-1 Prompt Router do?",
  },
  {
    name: "plan-mode",
    route: "/home",
    closeDrawer: true,
    type: "Plan my week around the Q3 roadmap.",
  },
  {
    name: "model-picker",
    route: "/home",
    clickText: ["GodMode Inference"],
    ready: ["Inference"],
  },
  {
    name: "slash-commands",
    route: "/home",
    closeDrawer: true,
    type: "/",
    ready: ["/help"],
  },
  {
    name: "dms-and-channels",
    route: "/home",
    closeDrawer: true,
    readyBefore: ["Digital Demo"],
    clickRole: [
      { role: "button", name: "Collapse Platform" },
      { role: "button", name: "Collapse Plugins" },
      { role: "button", name: "Collapse People" },
      { role: "button", name: "Collapse Agents" },
      { role: "button", name: "Collapse Coding Agents" },
    ],
  },
  { name: "structure", route: "/home", closeDrawer: true, readyBefore: ["Digital Demo"] },
  { name: "workspace-structure", route: "/home", closeDrawer: true, readyBefore: ["Digital Demo"] },
  { name: "personal-tools", route: "/home", closeDrawer: true, readyBefore: ["Digital Demo"] },
  { name: "digital-you", route: "/home", clickText: ["Digital Demo"], readyBefore: ["Digital Demo"] },
  { name: "tasks", route: "/home?tab=tasks", ready: ["Draft Q3 roadmap"] },
  { name: "calendar", route: "/home?tab=calendar", ready: ["Team sync"] },
  { name: "contacts", route: "/home?tab=contacts" },
  { name: "vault", route: "/home?tab=personal-vault" },
  { name: "notebooks", route: "/home?tab=notebooks" },
  { name: "wiki", route: "/home?tab=wiki", ready: ["Getting started with GodMode"] },
  {
    name: "marketplace",
    route: "/home?tab=marketplace",
    ready: ["Research Agent Pack"],
  },
  { name: "settings", route: "/home?tab=settings", ready: ["Settings"] },
  { name: "notifications", route: "/home?tab=notifications" },
  { name: "bank", route: "/home?tab=bank" },
  { name: "shared", route: "/home?tab=shared" },
  {
    name: "shared-and-marketplace",
    route: "/home?tab=marketplace",
    ready: ["Research Agent Pack"],
  },
  { name: "benchmarks", route: "/home?tab=benchmarks" },
  {
    name: "recursive-self-improvement",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Reflection" }],
  },
  { name: "releases", route: "/home?tab=releases" },
  { name: "agents", route: "/home?tab=agents", ready: ["Research Agent"], drawerWidth: 75 },
  {
    name: "coding-stage",
    route: "/home",
    clickText: ["Canvas", "Write"],
  },
  {
    name: "browser-stage",
    route: "/home",
    clickText: ["Canvas", "Browser"],
  },
  {
    name: "computer-use",
    route: "/home",
    clickText: ["Canvas", "Computer"],
  },
  { name: "objecttype-records", route: "/home?tab=records" },
  { name: "admin-updates", route: "/home?tab=admin" },
  { name: "godmode-inference", route: "/home?tab=inference-supply" },
  {
    name: "cursor-cloud",
    route: "/home?tab=personal-vault",
    clickRole: [
      { role: "tab", name: "Inference" },
      { role: "tab", name: "Advanced subscriptions" },
    ],
    ready: ["Cursor subscription"],
  },
  {
    name: "support",
    route: "/home",
    clickText: ["Intelligence"],
    readyBefore: ["Digital Demo"],
    closeDrawer: true,
    type: "How do I report a bug?",
  },
  { name: "automations", route: "/home?tab=workflows", ready: ["Workflows"] },
  { name: "connector", route: "/www/downloads" },
  { name: "desktop", route: "/www/downloads" },
  { name: "godmode-overview", route: "/?resource=site:overview" },
  {
    name: "godmode-overview-visitor",
    route: "/?resource=site:overview",
    visitor: true,
  },
  {
    name: "git-github-plugins",
    route: "/home?tab=marketplace",
    ready: ["Research Agent Pack"],
  },
  {
    name: "plugin-pipeline",
    route: "/home?tab=marketplace",
    ready: ["Research Agent Pack"],
  },
  {
    name: "model-harness-profiles",
    route: "/home?tab=agents",
    clickText: ["Pipeline"],
  },
  {
    name: "artifacts",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Artifacts" }],
  },
  {
    name: "memory",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Memory" }],
    ready: ["Summaries should stay short"],
  },
  {
    name: "reflection",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Reflection" }],
  },
  {
    name: "rules",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Rules" }],
  },
  {
    name: "skills",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Skills" }],
  },
  {
    name: "tools",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Tools" }],
  },
  {
    name: "harness-components",
    route: "/home?tab=knowledge",
    clickRole: [{ role: "tab", name: "Harness" }],
  },
];


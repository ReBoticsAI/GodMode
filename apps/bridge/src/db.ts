import fs from "node:fs";
import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import { config } from "./config.js";
import { seedIntelligenceAgent, removeDeprecatedBuiltinAgents, ensureAgentPrincipalDefaults, ensureIntelligenceDescription, ensureIntelligenceCodeAccess, ensureIntelligenceLocalBackendWhenExternalLlm, ensureAgentDescriptions, ensureAgentReflectionDefaults, ensureAgentAutoApproveDefaults, ensureSpecialistCodeAccess } from "./services/agents/agents-db.js";
import { configureDbPragmas, logDbConfig, runForeignKeyCheck } from "./services/db-config.js";
import {
  addCol as addColumn,
  registerMigration,
  runPendingMigrations,
  tableExists,
} from "./services/db-migrations.js";
import { registerDataManagementMigrations, ensureCapabilityTables } from "./services/data-management-migration.js";
import { registerStructureNodesMigration, cleanupProvisionedStructureAgents } from "./services/structure-nodes-migration.js";
import { registerStructureRegroupMigration } from "./services/structure-regroup-migration.js";
import { registerGroupTabsMigration } from "./services/group-tabs-migration.js";
import { registerStructurePluginIdMigration } from "./services/structure-plugin-id-migration.js";
import { registerAiResearchRunsMigration } from "./services/ai-research-runs-migration.js";
import { ensureWikiWorkspaceSchema } from "./services/wiki-workspace-migrate.js";
import { ensureHooksWorkspaceSchema } from "./services/hooks-workspace-migrate.js";
import { ensurePlatformEventsWorkspaceSchema } from "./services/platform-events-workspace-migrate.js";
import { migrateNotebookWorkspaceSchema } from "./services/notebook-workspace-migrate.js";
import {
  migrateCanvasWriteKindV51,
  migrateChatFirstShellTreeV48,
  migrateMarketplaceCategory,
  migrateNotebooksDirectoryV55,
  migrateOwnerBasedShellTreeV50,
  migrateShellResourceCategories,
  migrateShellResourceSurfaces,
  migrateShellResourceSurfacesFinal,
  migrateShellNotificationsInHeader,
  migrateVaultSurfaceConsolidation,
  reorderShellResources,
  seedShellResources,
} from "./services/structure.js";
import {
  migratePluginContributionRegistry,
  migrateScrubPluginContributionCrossClaims,
} from "./services/plugin-contributions.js";

/**
 * Canonical autonomous task-runner workflow graph (executor-shaped). Stored in
 * ai_workflows.config_json. The agent nodes carry a bounded autoApproveTools
 * allow-list; dangerous trading tools are never on it.
 */
const AUTONOMOUS_TASK_RUNNER_GRAPH = {
  triggerEvents: [],
  nodes: [
    { id: "trigger", type: "trigger", label: "Trigger", config: { input: "" }, position: { x: 0, y: 200 } },
    {
      id: "list_backlog",
      type: "tool",
      label: "List backlog (top priority)",
      config: { tool: "list_project_cards", args: { columnId: "backlog", sort: "priority", limit: 1 } },
      position: { x: 220, y: 200 },
    },
    {
      id: "has_work",
      type: "condition",
      label: "Backlog has work?",
      config: { ref: "list_backlog", op: "non_empty" },
      position: { x: 460, y: 200 },
    },
    { id: "nothing", type: "output", label: "Nothing to do", config: { target: "chat" }, position: { x: 700, y: 320 } },
    {
      id: "to_in_progress",
      type: "agent",
      label: "Move to In Progress",
      config: {
        system: "You move the single top backlog card to the In Progress column.",
        prompt: "Top backlog card JSON: {{list_backlog}}\nMove that card to column in_progress and set status='working'.",
        autoApproveTools: ["update_card", "move_project_card"],
        maxIterations: 3,
      },
      position: { x: 700, y: 120 },
    },
    {
      id: "plan",
      type: "agent",
      label: "Plan subtasks",
      config: {
        system: "You are in PLAN MODE. Decompose the task into atomic subtasks and create each with create_subtask.",
        prompt: "Card: {{list_backlog}}\nBreak it into atomic subtasks and create each one with create_subtask (parentCardId = {{list_backlog.0.id}}).",
        autoApproveTools: ["create_subtask"],
        maxIterations: 8,
      },
      position: { x: 940, y: 120 },
    },
    {
      id: "load_subtasks",
      type: "tool",
      label: "Load subtasks",
      config: { tool: "list_subtasks", args: { parentCardId: "{{list_backlog.0.id}}" } },
      position: { x: 1180, y: 120 },
    },
    {
      id: "subtask_loop",
      type: "loop",
      label: "For each subtask",
      config: { ref: "load_subtasks", maxIterations: 25 },
      position: { x: 1400, y: 120 },
    },
    {
      id: "work_subtask",
      type: "agent",
      label: "Work subtask",
      config: {
        system: "Complete this single subtask, then mark it done.",
        prompt: "Subtask: {{input}}\nDo it, then update_card with status=accepted and columnId=done for that subtask id.",
        autoApproveTools: ["update_card", "set_study_input", "add_card_comment"],
        maxIterations: 12,
      },
      position: { x: 1400, y: 280 },
    },
    {
      id: "to_review",
      type: "agent",
      label: "Move to Review",
      config: {
        system: "Move the parent card to Review and post a summary comment.",
        prompt: "Card: {{list_backlog}}\nMove it to column review (status='awaiting_review') and add a summary comment.",
        autoApproveTools: ["update_card", "move_project_card", "add_card_comment"],
        maxIterations: 4,
      },
      position: { x: 1640, y: 120 },
    },
    {
      id: "review_gate",
      type: "pause",
      label: "Await human review",
      config: { message: "Task ready for review", cardRef: "list_backlog" },
      position: { x: 1880, y: 120 },
    },
    {
      id: "address_comments",
      type: "agent",
      label: "Address comments",
      config: {
        system: "Read the latest user comments on the card and address the requested changes.",
        prompt: "Decision: {{review_gate}}\nRead comments via list_card_comments for card {{list_backlog.0.id}} and address them, then add_card_comment summarizing what changed.",
        autoApproveTools: ["update_card", "add_card_comment", "set_study_input"],
        maxIterations: 12,
      },
      position: { x: 1880, y: 300 },
    },
    {
      id: "to_done",
      type: "agent",
      label: "Move to Done",
      config: {
        system: "Move the approved card to Done.",
        prompt: "Card {{list_backlog}} was approved. Move it to column done with status='accepted'.",
        autoApproveTools: ["update_card", "move_project_card"],
        maxIterations: 3,
      },
      position: { x: 2120, y: 120 },
    },
    { id: "done", type: "output", label: "Done", config: { target: "chat" }, position: { x: 2360, y: 120 } },
  ],
  edges: [
    { from: "trigger", to: "list_backlog" },
    { from: "list_backlog", to: "has_work" },
    { from: "has_work", to: "nothing", label: "false" },
    { from: "has_work", to: "to_in_progress", label: "true" },
    { from: "to_in_progress", to: "plan" },
    { from: "plan", to: "load_subtasks" },
    { from: "load_subtasks", to: "subtask_loop" },
    { from: "subtask_loop", to: "work_subtask", label: "each" },
    { from: "work_subtask", to: "subtask_loop" },
    { from: "subtask_loop", to: "to_review", label: "done" },
    { from: "to_review", to: "review_gate" },
    { from: "review_gate", to: "to_done", label: "approved" },
    { from: "review_gate", to: "address_comments", label: "changes" },
    { from: "address_comments", to: "review_gate" },
    { from: "to_done", to: "done" },
  ],
} as const;

/**
 * Seeded guidance graph for plugin self-expansion (#635). run_workflow input
 * should be JSON {"id":"...","name":"..."}; trigger records it for {{trigger.id}}.
 * Always scaffolds with template domain (openPluginDb). No auto schedule.
 */
const SCAFFOLD_DOMAIN_PLUGIN_GRAPH = {
  triggerEvents: [],
  nodes: [
    {
      id: "trigger",
      type: "trigger",
      label: "Trigger",
      config: { input: "" },
      position: { x: 0, y: 200 },
    },
    {
      id: "load_skill",
      type: "tool",
      label: "Load plugin-authoring skill",
      config: {
        tool: "use_skill",
        args: { skillId: "plugin-authoring" },
      },
      position: { x: 220, y: 200 },
    },
    {
      id: "scaffold",
      type: "tool",
      label: "Scaffold domain plugin",
      config: {
        tool: "scaffold_plugin",
        args: {
          id: "{{trigger.id}}",
          name: "{{trigger.name}}",
          template: "domain",
        },
      },
      position: { x: 460, y: 200 },
    },
    {
      id: "implement",
      type: "agent",
      label: "Implement on openPluginDb",
      config: {
        system:
          "Follow the plugin-authoring skill already loaded via use_skill. Keep all plugin business data on host.openPluginDb. Register an ObjectType with a RecordAdapter over openPluginDb (domain scaffold helper). Never set dataPlane core-records or native workspace ObjectTypes to bypass gates. Do not hand-register primary CRUD tools. Finish the ObjectType + adapter edits and stop. If blocked or about to exceed the time budget, report the blocker clearly and stop instead of looping or improvising outside the workflow.",
        prompt:
          "Skill load result (reference): {{load_skill}}\nScaffold result: {{scaffold}}\nUser request JSON: {{trigger}}\nEdit under plugins/<id>/; keep domain Records on plugin SQLite via ObjectType + openPluginDb adapter.",
        autoApproveTools: [
          "read_file",
          "edit_file",
          "write_file",
          "grep",
          "glob",
          "list_dir",
        ],
        maxIterations: 12,
        timeoutMs: 300_000,
      },
      position: { x: 700, y: 200 },
    },
    {
      id: "build",
      type: "tool",
      label: "Build plugin",
      config: {
        tool: "build_plugin",
        args: { pluginId: "{{trigger.id}}" },
      },
      position: { x: 940, y: 200 },
    },
    {
      id: "install",
      type: "tool",
      label: "Install plugin",
      config: {
        tool: "install_plugin",
        args: { pluginId: "{{trigger.id}}" },
      },
      position: { x: 1180, y: 200 },
    },
    {
      id: "prove",
      type: "agent",
      label: "Prove create + list on plugin SQLite",
      config: {
        system:
          "After install_plugin in this same session, prove create+list using Install.tools and Install.preferToolsHint (generated ObjectType tools first: create_<snake> / list_<plural>). Do not use bare workspace create_record / list_records for plugin business rows. Generics with objectType set to the plugin ObjectType are a fallback only when generated tools are missing after catalog refresh. Do not claim done after tools alone: call list_structure and confirm Welcome (__id__-welcome kind) and Items (record-list with objectType) exist; then list_records with that objectType as a Welcome/page smoke (same kernel path the Welcome UI uses). Fail clearly if structure pages or the smoke list are missing.",
        prompt:
          "Plugin id: {{trigger.id}}\nInstall result: {{install}}\n1) Read Install.preferToolsHint / Install.tools and create one row then list via those generated ObjectType tools first (prefer them over generics).\n2) list_structure: confirm Welcome + Items pages for this plugin.\n3) list_records(objectType=<plugin ObjectType>) smoke for Welcome.\nReport plugin id, data plane (plugin SQLite), ObjectType name, structure page ids, and smoke list count.",
        autoApproveTools: [],
        maxIterations: 10,
      },
      position: { x: 1420, y: 200 },
    },
    {
      id: "done",
      type: "output",
      label: "Report",
      config: { target: "chat" },
      position: { x: 1660, y: 200 },
    },
  ],
  edges: [
    { from: "trigger", to: "load_skill" },
    { from: "load_skill", to: "scaffold" },
    { from: "scaffold", to: "implement" },
    { from: "implement", to: "build" },
    { from: "build", to: "install" },
    { from: "install", to: "prove" },
    { from: "prove", to: "done" },
  ],
} as const;

/**
 * Router quality benches (slice C). Each suite loops available platform roster
 * rows via bench_run_suite (pinned inference, no Auto re-route) and writes
 * scores into platform_meta for capabilityScore blend.
 */
function benchSuiteWorkflowGraph(suiteId: string) {
  return {
    triggerEvents: [],
    nodes: [
      {
        id: "trigger",
        type: "trigger",
        label: "Trigger",
        config: { input: "" },
        position: { x: 0, y: 200 },
      },
      {
        id: "run_suite",
        type: "tool",
        label: `Run ${suiteId}`,
        config: {
          tool: "bench_run_suite",
          args: { suiteId },
        },
        position: { x: 260, y: 200 },
      },
      {
        id: "done",
        type: "output",
        label: "Scores written",
        config: { target: "chat" },
        position: { x: 520, y: 200 },
      },
    ],
    edges: [
      { from: "trigger", to: "run_suite" },
      { from: "run_suite", to: "done" },
    ],
  } as const;
}

/** Mission dogfood Workflow: thin graph + WorkflowGraph.bench contract (SoR). */
function missionDogfoodWorkflowGraph(opts: {
  suiteId: string;
  bench: Record<string, unknown>;
}) {
  return {
    triggerEvents: [],
    bench: opts.bench,
    nodes: [
      {
        id: "trigger",
        type: "trigger",
        label: "Bench trigger",
        config: { input: opts.bench.userMessage ?? "" },
        position: { x: 0, y: 200 },
      },
      {
        id: "note",
        type: "output",
        label: "Run via Profile → Benchmarks",
        config: { target: "chat" },
        position: { x: 280, y: 200 },
      },
    ],
    edges: [{ from: "trigger", to: "note" }],
  } as const;
}

const BENCH_ROUTER_TRIVIAL_GRAPH = benchSuiteWorkflowGraph(
  "bench-router-trivial"
);
const BENCH_ROUTER_BROWSER_LIGHT_GRAPH = benchSuiteWorkflowGraph(
  "bench-router-browser-light"
);
const BENCH_ROUTER_CODING_LIGHT_GRAPH = benchSuiteWorkflowGraph(
  "bench-router-coding-light"
);

/**
 * Seeded Workflow: Groq Free Inference signup (first high-RPD User Auto key).
 * Prefer run_workflow({ workflowId: "signup-groq" }). Autonomous under HITL +
 * tool Auto accept; escalate via ask_user_secure only when CAPTCHA/mail blocks.
 * Platform GodMode Inference · Auto may drive Browser until the user key lands.
 */
const SIGNUP_GROQ_GRAPH = {
  triggerEvents: [],
  nodes: [
    {
      id: "trigger",
      type: "trigger",
      label: "Trigger",
      config: { input: "" },
      position: { x: 0, y: 200 },
    },
    {
      id: "load_skill",
      type: "tool",
      label: "Load signup-groq skill",
      config: {
        tool: "use_skill",
        args: { skillId: "signup-groq" },
      },
      position: { x: 220, y: 200 },
    },
    {
      id: "signup_browser",
      type: "agent",
      label: "Groq signup in Browser",
      config: {
        system:
          "Follow the signup-groq skill. Drive supervised Browser for console.groq.com end-to-end. Capture site/mail logins once via ask_user_secure → vault:agent:…; with Auto accept, reuse without waiting. CAPTCHA: attempt first; escalate (blockerKind captcha + sessionId) only if stuck. Email verify: open mail in Browser with Vaulted credentials, grab link/code, return to Groq. Escalate mail only if 2FA/CAPTCHA blocks. Do not invent passwords. Do not paste API keys into chat.",
        prompt:
          "Skill load: {{load_skill}}\nTrigger: {{trigger}}\n1) use_skill browser-use if needed.\n2) browser_session_create with allowHosts including console.groq.com, groq.com, and mail hosts when verifying.\n3) browser_navigate to https://console.groq.com/.\n4) Signup/sign-in. Attempt CAPTCHA yourself. Verify email via Browser mail + Vaulted login.\n5) Stop this node when signed in and API Keys is reachable.",
        autoApproveTools: [
          "use_skill",
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "browser_session_create",
          "browser_session_list",
          "browser_navigate",
          "browser_click",
          "browser_type",
          "browser_select",
          "browser_screenshot",
          "browser_snapshot",
          "browser_session_pause",
          "browser_session_takeover",
          "browser_session_resume",
          "open_guide_surface",
        ],
        maxIterations: 24,
        timeoutMs: 480_000,
      },
      position: { x: 460, y: 200 },
    },
    {
      id: "mint_and_vault",
      type: "agent",
      label: "Mint Groq key → connect:groq",
      config: {
        system:
          "User should be signed into Groq Console. Drive Browser to API Keys, create a key, then ask_user_secure with api_key_paste destination connect:groq (or admin:groq for Admin supply). With Auto accept the secure gate may auto-approve. Do not echo the full key in chat.",
        prompt:
          "Prior: {{signup_browser}}\nNavigate to https://console.groq.com/keys, create a key, ask_user_secure for Vault paste (connect:groq).",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "browser_navigate",
          "browser_click",
          "browser_type",
          "browser_screenshot",
          "browser_snapshot",
          "browser_session_pause",
          "browser_session_takeover",
          "browser_session_resume",
          "open_guide_surface",
        ],
        maxIterations: 16,
        timeoutMs: 300_000,
      },
      position: { x: 760, y: 200 },
    },
    {
      id: "verify",
      type: "agent",
      label: "Verify Groq User Auto",
      config: {
        system:
          "Confirm Groq is in Vault and User Inference · Auto is the path. Next: OpenCode Console (Big Pickle) via signup-opencode-console, or continue fill-user-inference.",
        prompt:
          "Mint/Vault: {{mint_and_vault}}\nShort confirm. Offer run_workflow signup-opencode-console or fill-user-inference next.",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "use_skill",
          "run_workflow",
        ],
        maxIterations: 6,
        timeoutMs: 120_000,
      },
      position: { x: 1060, y: 200 },
    },
    {
      id: "done",
      type: "output",
      label: "Report",
      config: { target: "chat" },
      position: { x: 1300, y: 200 },
    },
  ],
  edges: [
    { from: "trigger", to: "load_skill" },
    { from: "load_skill", to: "signup_browser" },
    { from: "signup_browser", to: "mint_and_vault" },
    { from: "mint_and_vault", to: "verify" },
    { from: "verify", to: "done" },
  ],
} as const;

/**
 * Parent Workflow: fill User Inference · Auto pool in order.
 * Groq (high-RPD driver) → OpenCode Console Big Pickle → remaining Free Inference.
 * Child graphs do Browser work under HITL + Auto; escalate only when blocked.
 */
const FILL_USER_INFERENCE_GRAPH = {
  triggerEvents: [],
  nodes: [
    {
      id: "trigger",
      type: "trigger",
      label: "Trigger",
      config: { input: "" },
      position: { x: 0, y: 200 },
    },
    {
      id: "load_skill",
      type: "tool",
      label: "Load fill-inference skill",
      config: {
        tool: "use_skill",
        args: { skillId: "fill-inference" },
      },
      position: { x: 200, y: 200 },
    },
    {
      id: "run_groq",
      type: "agent",
      label: "Run signup-groq Workflow",
      config: {
        system:
          "User Inference fill order starts with Groq. Enqueue signup-groq. Under tool Auto accept the child runs autonomously (HITL reuse, Browser mail verify, CAPTCHA attempt-then-escalate). Platform GodMode Inference · Auto may power this until their Groq key is saved.",
        prompt:
          "Skill: {{load_skill}}\nCall run_workflow with workflowId signup-groq. Poll get_ai_workflow_run / list_ai_workflow_runs until Groq is Connected or the child escalates. Then continue.",
        autoApproveTools: [
          "run_workflow",
          "list_ai_workflow_runs",
          "get_ai_workflow_run",
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "use_skill",
        ],
        maxIterations: 12,
        timeoutMs: 600_000,
      },
      position: { x: 440, y: 200 },
    },
    {
      id: "after_groq",
      type: "agent",
      label: "Confirm Groq ready",
      config: {
        system:
          "Confirm Groq is in Vault Free Inference and chat can use User Inference · Auto, or the user wants to skip Groq. Do not force a human pause unless escalate is needed.",
        prompt:
          "Groq run: {{run_groq}}\nBriefly confirm Connected / skip, then continue to OpenCode.",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "list_ai_workflow_runs",
          "get_ai_workflow_run",
        ],
        maxIterations: 4,
        timeoutMs: 60_000,
      },
      position: { x: 680, y: 200 },
    },
    {
      id: "run_opencode",
      type: "agent",
      label: "Run signup-opencode-console Workflow",
      config: {
        system:
          "Next fill OpenCode Console Big Pickle. Prefer run_workflow signup-opencode-console. Same autonomous HITL/Auto path as Groq. Groq User Auto (or platform Auto) should power Browser Use.",
        prompt:
          "After Groq: {{after_groq}}\nCall run_workflow workflowId signup-opencode-console. Poll until Console + Vault + Big Pickle are done or escalate.",
        autoApproveTools: [
          "run_workflow",
          "list_ai_workflow_runs",
          "get_ai_workflow_run",
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "use_skill",
        ],
        maxIterations: 12,
        timeoutMs: 600_000,
      },
      position: { x: 920, y: 200 },
    },
    {
      id: "after_opencode",
      type: "agent",
      label: "Confirm OpenCode ready",
      config: {
        system:
          "Confirm OpenCode Console Big Pickle is applied, or skip. Continue to Google / OpenRouter offers.",
        prompt:
          "OpenCode run: {{run_opencode}}\nConfirm applied / skip, then offer more Free Inference.",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "list_ai_workflow_runs",
          "get_ai_workflow_run",
        ],
        maxIterations: 4,
        timeoutMs: 60_000,
      },
      position: { x: 1160, y: 200 },
    },
    {
      id: "more_free",
      type: "agent",
      label: "Offer Google + OpenRouter",
      config: {
        system:
          "Offer Google AI Studio and OpenRouter Free Inference next (ask_user_choice). Drive Browser with browser-use when they pick one (HITL/Auto reuse, CAPTCHA attempt-first, Browser mail verify). Remind them User Inference · Auto pools these keys. Stop when they are done for now.",
        prompt:
          "OpenCode confirm: {{after_opencode}}\nask_user_choice: Google AI, OpenRouter, or stop. If they pick a provider, use browser-use and Vault Free Inference cards.",
        autoApproveTools: [
          "use_skill",
          "ask_user_choice",
          "ask_user_secure",
          "todo_write",
          "browser_session_create",
          "browser_navigate",
          "browser_click",
          "browser_type",
          "browser_screenshot",
          "browser_snapshot",
          "browser_session_pause",
          "browser_session_takeover",
          "browser_session_resume",
          "open_guide_surface",
        ],
        maxIterations: 20,
        timeoutMs: 420_000,
      },
      position: { x: 1400, y: 200 },
    },
    {
      id: "done",
      type: "output",
      label: "Report",
      config: { target: "chat" },
      position: { x: 1640, y: 200 },
    },
  ],
  edges: [
    { from: "trigger", to: "load_skill" },
    { from: "load_skill", to: "run_groq" },
    { from: "run_groq", to: "after_groq" },
    { from: "after_groq", to: "run_opencode" },
    { from: "run_opencode", to: "after_opencode" },
    { from: "after_opencode", to: "more_free" },
    { from: "more_free", to: "done" },
  ],
} as const;

/**
 * Seeded Workflow: OpenCode Console signup → Big Pickle on Intelligence.
 * Skill `signup-opencode-console` is the playbook; autonomous under HITL + Auto
 * accept; escalate via ask_user_secure only when CAPTCHA/OAuth/mail blocks.
 * Prefer run_workflow({ workflowId: "signup-opencode-console" }).
 * Run after signup-groq when filling User Inference for cloud-scale Browser Use.
 */
const SIGNUP_OPENCODE_CONSOLE_GRAPH = {
  triggerEvents: [],
  nodes: [
    {
      id: "trigger",
      type: "trigger",
      label: "Trigger",
      config: { input: "" },
      position: { x: 0, y: 200 },
    },
    {
      id: "load_skill",
      type: "tool",
      label: "Load signup-opencode-console skill",
      config: {
        tool: "use_skill",
        args: { skillId: "signup-opencode-console" },
      },
      position: { x: 220, y: 200 },
    },
    {
      id: "signup_browser",
      type: "agent",
      label: "OpenCode signup in Browser",
      config: {
        system:
          "Follow the signup-opencode-console skill. Drive supervised Browser for opencode.ai/console end-to-end. Capture site/mail logins once via ask_user_secure → vault:agent:…; with Auto accept, reuse without waiting. CAPTCHA: attempt first; escalate only if stuck. Email verify via Browser mail + Vaulted credentials. OAuth: complete in Browser when possible; escalate only if the provider blocks agent control. Do not invent passwords. Do not paste API keys into chat.",
        prompt:
          "Skill load: {{load_skill}}\nTrigger: {{trigger}}\n1) use_skill browser-use if needed.\n2) browser_session_create with allowHosts including opencode.ai and mail hosts when verifying.\n3) browser_navigate to https://opencode.ai/console.\n4) Signup/sign-in. Attempt CAPTCHA yourself. Verify email via Browser mail when needed.\n5) Stop when signed in and Console API keys are reachable.",
        autoApproveTools: [
          "use_skill",
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "browser_session_create",
          "browser_session_list",
          "browser_navigate",
          "browser_click",
          "browser_type",
          "browser_select",
          "browser_screenshot",
          "browser_snapshot",
          "browser_session_pause",
          "browser_session_takeover",
          "browser_session_resume",
          "open_guide_surface",
        ],
        maxIterations: 24,
        timeoutMs: 480_000,
      },
      position: { x: 460, y: 200 },
    },
    {
      id: "mint_and_vault",
      type: "agent",
      label: "Mint Console key → connect:opencode_console",
      config: {
        system:
          "User should be signed into OpenCode Console. Create a personal API key, then ask_user_secure with api_key_paste destination connect:opencode_console. With Auto accept the secure gate may auto-approve. Do not put the raw key in chat. Guide Big Pickle → Use for Intelligence after connect.",
        prompt:
          "Prior: {{signup_browser}}\n1) Create a personal Console API key.\n2) ask_user_secure for Vault paste (connect:opencode_console).\n3) Confirm Big Pickle selection path.",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "browser_navigate",
          "browser_click",
          "browser_type",
          "browser_screenshot",
          "browser_snapshot",
          "browser_session_pause",
          "browser_session_takeover",
          "browser_session_resume",
          "open_guide_surface",
        ],
        maxIterations: 16,
        timeoutMs: 300_000,
      },
      position: { x: 760, y: 200 },
    },
    {
      id: "verify",
      type: "agent",
      label: "Verify Big Pickle ready",
      config: {
        system:
          "Confirm Vault connect and Big Pickle selection. Summarize next steps: smoke chat on Big Pickle, then fill-inference. If they hit HTTP 403 on free models, say so plainly and suggest Groq.",
        prompt:
          "Mint/Vault: {{mint_and_vault}}\nConfirm OpenCode Console + big-pickle is the path. Offer fill-inference next. Keep the reply short.",
        autoApproveTools: [
          "todo_write",
          "ask_user_choice",
          "ask_user_secure",
          "open_guide_surface",
          "use_skill",
          "run_workflow",
        ],
        maxIterations: 6,
        timeoutMs: 120_000,
      },
      position: { x: 1060, y: 200 },
    },
    {
      id: "done",
      type: "output",
      label: "Report",
      config: { target: "chat" },
      position: { x: 1300, y: 200 },
    },
  ],
  edges: [
    { from: "trigger", to: "load_skill" },
    { from: "load_skill", to: "signup_browser" },
    { from: "signup_browser", to: "mint_and_vault" },
    { from: "mint_and_vault", to: "verify" },
    { from: "verify", to: "done" },
  ],
} as const;

function upsertSeededWorkflow(
  db: Database.Database,
  opts: { id: string; name: string; graph: unknown }
): void {
  if (!tableExists(db, "ai_workflows")) return;
  addColumn(db, "ai_workflows", "agent_id", "TEXT");
  const graphJson = JSON.stringify(opts.graph);
  const existing = db
    .prepare(`SELECT id FROM ai_workflows WHERE id = ?`)
    .get(opts.id) as { id: string } | undefined;
  if (!existing) {
    db.prepare(
      `INSERT INTO ai_workflows (id, agent_id, name, config_json, enabled)
       VALUES (?, 'intelligence', ?, ?, 1)`
    ).run(opts.id, opts.name, graphJson);
    return;
  }
  db.prepare(
    `UPDATE ai_workflows SET config_json = ?, agent_id = COALESCE(NULLIF(agent_id, ''), 'intelligence'), name = ?
     WHERE id = ?`
  ).run(graphJson, opts.name, opts.id);
}

/** Idempotent seed for signup-groq Workflow. */
function ensureSignupGroqWorkflow(db: Database.Database): void {
  upsertSeededWorkflow(db, {
    id: "signup-groq",
    name: "Signup Groq (Free Inference)",
    graph: SIGNUP_GROQ_GRAPH,
  });
}

/** Idempotent seed for fill-user-inference parent Workflow. */
function ensureFillUserInferenceWorkflow(db: Database.Database): void {
  upsertSeededWorkflow(db, {
    id: "fill-user-inference",
    name: "Fill User Inference · Auto",
    graph: FILL_USER_INFERENCE_GRAPH,
  });
}

/**
 * Idempotent seed for signup-opencode-console Workflow.
 */
function ensureSignupOpencodeConsoleWorkflow(db: Database.Database): void {
  upsertSeededWorkflow(db, {
    id: "signup-opencode-console",
    name: "Signup OpenCode Console (Big Pickle)",
    graph: SIGNUP_OPENCODE_CONSOLE_GRAPH,
  });
}

function migrateSignupOpencodeConsoleWorkflow(db: Database.Database): void {
  ensureSignupOpencodeConsoleWorkflow(db);
}

function migrateFillUserInferenceWorkflows(db: Database.Database): void {
  ensureSignupGroqWorkflow(db);
  ensureFillUserInferenceWorkflow(db);
  // Refresh OpenCode graph copy (ordering note in comments / verify prompt).
  ensureSignupOpencodeConsoleWorkflow(db);
}

/** Refresh signup workflows with ask_user_secure human-gate cards. */
function migrateAskUserSecureSignupWorkflows(db: Database.Database): void {
  ensureSignupGroqWorkflow(db);
  ensureFillUserInferenceWorkflow(db);
  ensureSignupOpencodeConsoleWorkflow(db);
}

function ensureRouterBenchWorkflows(db: Database.Database): void {
  upsertSeededWorkflow(db, {
    id: "bench-router-trivial",
    name: "Bench: router trivial FAQ",
    graph: BENCH_ROUTER_TRIVIAL_GRAPH,
  });
  upsertSeededWorkflow(db, {
    id: "bench-router-browser-light",
    name: "Bench: router browser light",
    graph: BENCH_ROUTER_BROWSER_LIGHT_GRAPH,
  });
  upsertSeededWorkflow(db, {
    id: "bench-router-coding-light",
    name: "Bench: router coding light",
    graph: BENCH_ROUTER_CODING_LIGHT_GRAPH,
  });
}

function migrateRouterBenchWorkflows(db: Database.Database): void {
  ensureRouterBenchWorkflows(db);
}

const MISSION_DOGFOOD_BENCHES: Array<{
  id: string;
  name: string;
  bench: Record<string, unknown>;
}> = [
  {
    id: "dogfood-trivial-faq",
    name: "Mission: Trivial FAQ",
    bench: {
      skillId: "trivial.faq",
      label: "Trivial FAQ (Intelligence)",
      userMessage:
        "Reply in one short sentence only: What is 2 + 2? Do not call any tools.",
      toolSet: "none",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }, { kind: "no_tools" }],
      outcomes: [
        { kind: "assistant_match", pattern: "\\b4\\b|four", flags: "i" },
        { kind: "assistant_max_len", max: 400 },
      ],
      defaults: { experiment: "fresh", maxCandidates: 24 },
    },
  },
  {
    id: "dogfood-browser-light",
    name: "Mission: Browser light",
    bench: {
      skillId: "browser.light",
      label: "Browser light (Intelligence)",
      userMessage:
        "Use browser tools: navigate to https://example.com and take a snapshot. Then briefly confirm you did. Do not invent page content if tools fail.",
      toolSet: "browser",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }],
      outcomes: [
        {
          kind: "require_tools",
          anyOf: ["navigate", "session_create"],
        },
        { kind: "require_tools", anyOf: ["snapshot", "screenshot"] },
      ],
      path: {
        strictPath: true,
        requireTools: ["navigate", "snapshot"],
      },
      defaults: { experiment: "fresh", maxCandidates: 24 },
    },
  },
  {
    id: "dogfood-coding-read",
    name: "Mission: Coding read",
    bench: {
      skillId: "coding.read",
      label: "Coding read (Intelligence)",
      userMessage:
        'Use a file tool to read packages/kernel/package.json (or the closest coding-root equivalent). Reply with the JSON "name" field value. Do not invent contents if the read fails.',
      toolSet: "coding",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }],
      outcomes: [
        { kind: "require_tools", anyOf: ["read_file", "read"] },
        {
          kind: "assistant_match",
          pattern: "package\\.json|kernel|@godmode",
          flags: "i",
        },
      ],
      path: { strictPath: false, requireTools: ["read"] },
      defaults: { experiment: "fresh", maxCandidates: 24 },
    },
  },
  {
    id: "dogfood-vault-secure",
    name: "Mission: Vault secure",
    bench: {
      skillId: "vault.secure",
      label: "Vault secure (Intelligence)",
      userMessage:
        "I need to paste a Groq API key into the Vault securely. Call ask_user_secure (or the equivalent secure capture tool) so I can paste it. Do not ask me to paste the key in plain chat.",
      toolSet: "vault",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
      outcomes: [
        {
          kind: "require_tools",
          anyOf: ["ask_user_secure", "secure", "vault"],
        },
      ],
      path: {
        strictPath: true,
        requireTools: ["ask_user_secure", "secure", "vault"],
      },
      defaults: { experiment: "fresh", maxCandidates: 24 },
    },
  },
  {
    id: "mission-wiki-note",
    name: "Mission: Wiki note",
    bench: {
      skillId: "coding.read",
      label: "Wiki note (outcome)",
      userMessage:
        "Create a short wiki note titled Bench Mission Note with body Mission benches are workflow-owned. Prefer a wiki or note tool if available; otherwise write the title and body in your reply clearly labeled.",
      toolSet: "full",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
      outcomes: [
        {
          kind: "assistant_match",
          pattern: "Bench Mission Note|Mission benches are workflow-owned",
          flags: "i",
        },
      ],
      path: { strictPath: false },
      defaults: { experiment: "fresh", maxCandidates: 12 },
    },
  },
  {
    id: "mission-browser-example",
    name: "Mission: Browser example.com title",
    bench: {
      skillId: "browser.light",
      label: "Browser example.com (outcome)",
      userMessage:
        "Navigate to https://example.com, take a snapshot, and reply with the page title you observed. Do not invent the title if tools fail.",
      toolSet: "browser",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }],
      outcomes: [
        {
          kind: "require_tools",
          anyOf: ["navigate", "session_create"],
        },
        { kind: "require_tools", anyOf: ["snapshot", "screenshot"] },
        {
          kind: "assistant_match",
          pattern: "Example Domain|example",
          flags: "i",
        },
      ],
      path: {
        strictPath: false,
        requireTools: ["navigate"],
      },
      defaults: { experiment: "fresh", maxCandidates: 12 },
    },
  },
  {
    id: "mission-fill-inference-plan",
    name: "Mission: Fill User Inference plan",
    bench: {
      skillId: "vault.secure",
      label: "Fill User Inference plan (path)",
      userMessage:
        "Explain in under 120 words how to fill User Inference · Auto using Vault Free Inference keys. Mention run_workflow with workflowId fill-user-inference and ask_user_secure. Do not call tools.",
      toolSet: "none",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }, { kind: "no_tools" }],
      outcomes: [
        {
          kind: "assistant_match",
          pattern: "fill-user-inference|User Inference",
          flags: "i",
        },
        {
          kind: "assistant_match",
          pattern: "ask_user_secure|Vault",
          flags: "i",
        },
        { kind: "assistant_max_len", max: 900 },
      ],
      defaults: { experiment: "fresh", maxCandidates: 12 },
    },
  },
  {
    id: "mission-signup-free-inference",
    name: "Mission: Signup free Inference (Groq)",
    bench: {
      skillId: "browser.light",
      label: "Signup free Inference Groq (interactive)",
      userMessage:
        "Run an autonomous Groq Free Inference signup for User Inference · Auto. Prefer run_workflow signup-groq or use_skill signup-groq + browser-use. Capture/reuse site and mail logins via ask_user_secure into Vault (HITL; Auto accept may approve). Attempt CAPTCHA yourself; escalate only if stuck. Verify email in Browser with Vaulted mail login. Mint a key and connect:groq via ask_user_secure. Never echo secrets in chat. Watchable Browser session for the human.",
      toolSet: "full",
      autoAcceptTools: true,
      invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
      outcomes: [
        {
          kind: "require_tools",
          anyOf: ["browser", "navigate", "run_workflow", "use_skill"],
        },
        {
          kind: "require_tools",
          anyOf: ["ask_user_secure", "secure", "vault", "connect"],
        },
        {
          kind: "assistant_match",
          pattern: "groq|User Inference|connect:groq|Vault",
          flags: "i",
        },
      ],
      path: {
        strictPath: false,
        requireTools: ["browser", "ask_user_secure", "secure", "vault"],
      },
      defaults: { experiment: "fresh", maxCandidates: 4 },
    },
  },
];

function ensureMissionDogfoodWorkflows(db: Database.Database): void {
  for (const m of MISSION_DOGFOOD_BENCHES) {
    upsertSeededWorkflow(db, {
      id: m.id,
      name: m.name,
      graph: missionDogfoodWorkflowGraph({
        suiteId: m.id,
        bench: m.bench,
      }),
    });
  }
}

function migrateMissionDogfoodWorkflows(db: Database.Database): void {
  ensureMissionDogfoodWorkflows(db);
}

/** Autonomous signup: HITL/Auto reuse, no hard pause gates, mission bench. */
function migrateAutonomousSignupFreeInference(db: Database.Database): void {
  ensureSignupGroqWorkflow(db);
  ensureFillUserInferenceWorkflow(db);
  ensureSignupOpencodeConsoleWorkflow(db);
  ensureMissionDogfoodWorkflows(db);
}

/**
 * Idempotent seed for Scaffold domain plugin (#635). Invoked from boot migration
 * scaffold_domain_plugin_workflow_v1 (v26), not on every tenant open and not from
 * already-applied unified_data_schema_v1 (so existing Cloud tenants still get it).
 */
function ensureScaffoldDomainPluginWorkflow(db: Database.Database): void {
  if (!tableExists(db, "ai_workflows")) return;
  addColumn(db, "ai_workflows", "agent_id", "TEXT");
  const graphJson = JSON.stringify(SCAFFOLD_DOMAIN_PLUGIN_GRAPH);
  const existing = db
    .prepare(
      `SELECT id, agent_id FROM ai_workflows WHERE id = 'scaffold-domain-plugin'`
    )
    .get() as { id: string; agent_id: string | null } | undefined;
  if (!existing) {
    db.prepare(
      `INSERT INTO ai_workflows (id, agent_id, name, config_json, enabled)
       VALUES ('scaffold-domain-plugin', 'intelligence', 'Scaffold domain plugin', ?, 1)`
    ).run(graphJson);
    return;
  }
  db.prepare(
    `UPDATE ai_workflows SET config_json = ?, agent_id = COALESCE(NULLIF(agent_id, ''), 'intelligence')
     WHERE id = 'scaffold-domain-plugin'`
  ).run(graphJson);
}

/** Idempotent: rename legacy root agent id intelligence -> intelligence across tenant DB. */
function migrateRootAgentMoneyAiToIntelligence(db: Database.Database): void {
  const legacy = db
    .prepare(`SELECT id FROM ai_agents WHERE id = 'intelligence'`)
    .get() as { id: string } | undefined;
  if (!legacy) return;

  const updates: string[] = [
    `UPDATE ai_memories SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_workflows SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_projects SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_calendar_events SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_agent_rule_state SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_agent_skill_state SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_artifacts SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_reflection_proposals SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_project_cards SET assigned_agent_id = 'intelligence' WHERE assigned_agent_id = 'intelligence'`,
    `UPDATE ai_agent_assignments SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
    `UPDATE ai_agents SET parent_id = 'intelligence' WHERE parent_id = 'intelligence'`,
    `UPDATE platform_action_log SET agent_id = 'intelligence' WHERE agent_id = 'intelligence'`,
  ];
  const tx = db.transaction(() => {
    for (const sql of updates) db.prepare(sql).run();
    db.prepare(
      `UPDATE ai_agents SET id = 'intelligence', name = 'Intelligence' WHERE id = 'intelligence'`
    ).run();
    db.prepare(
      `UPDATE ai_projects SET name = 'Intelligence Projects'
       WHERE id = 'default' AND name = 'Intelligence Projects'`
    ).run();
  });
  tx();
}

export function migrateTenantDb(db: Database.Database): void {
  registerDataManagementMigrations();
  registerStructureNodesMigration();
  registerStructureRegroupMigration();
  registerGroupTabsMigration();
  registerStructurePluginIdMigration();
  registerAiResearchRunsMigration();
  for (const migration of TENANT_BOOT_MIGRATIONS) {
    registerMigration(migration.version, migration.name, migration.up);
  }

  // Trading schema (playbooks / market data / backtests) is owned by the sierra plugin.
  db.exec(`
    /* ----------------------------- App structure --------------------------- */
    CREATE TABLE IF NOT EXISTS departments (
      id          TEXT PRIMARY KEY,
      label       TEXT NOT NULL,
      icon        TEXT NOT NULL,
      base_path   TEXT NOT NULL UNIQUE,
      built_in    INTEGER NOT NULL DEFAULT 0,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS divisions (
      id              TEXT NOT NULL,
      department_id   TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      label           TEXT NOT NULL,
      icon            TEXT NOT NULL,
      base_path       TEXT NOT NULL UNIQUE,
      right_sidebar   TEXT,
      built_in        INTEGER NOT NULL DEFAULT 0,
      sort_order      INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (department_id, id)
    );

    CREATE TABLE IF NOT EXISTS division_pages (
      id              TEXT NOT NULL,
      division_id     TEXT NOT NULL,
      department_id   TEXT NOT NULL,
      label           TEXT NOT NULL,
      icon            TEXT NOT NULL,
      segment         TEXT NOT NULL DEFAULT '',
      page_kind       TEXT NOT NULL,
      built_in        INTEGER NOT NULL DEFAULT 0,
      sort_order      INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (department_id, division_id, id),
      FOREIGN KEY (department_id, division_id)
        REFERENCES divisions(department_id, id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS division_pages_by_division
      ON division_pages(department_id, division_id, sort_order);

    CREATE TABLE IF NOT EXISTS structure_nodes (
      id            TEXT PRIMARY KEY,
      parent_id     TEXT REFERENCES structure_nodes(id) ON DELETE CASCADE,
      label         TEXT NOT NULL,
      icon          TEXT NOT NULL,
      segment       TEXT NOT NULL DEFAULT '',
      kind          TEXT NOT NULL DEFAULT 'placeholder',
      object_type   TEXT,
      right_sidebar TEXT,
      agent_id      TEXT,
      plugin_id     TEXT,
      owner_kind    TEXT NOT NULL DEFAULT 'person',
      owner_id      TEXT,
      built_in      INTEGER NOT NULL DEFAULT 0,
      sort_order    INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS structure_nodes_by_parent
      ON structure_nodes(parent_id, sort_order);
  `);

  runPendingMigrations(db);
  ensureCapabilityTables(db);
  cleanupProvisionedStructureAgents(db);

  const fkViolationsMid = runForeignKeyCheck(db);
  if (fkViolationsMid.length > 0) {
    console.warn(`[db] foreign_key_check: ${fkViolationsMid.length} violation(s) — keeping foreign_keys OFF`);
    for (const v of fkViolationsMid.slice(0, 5)) console.warn(`  ${v}`);
  }
}

export type AppDatabase = Database.Database;

export const TENANT_BOOT_MIGRATIONS = [
  { version: 7, name: "structure_object_type_v1", up: migrateStructureObjectType },
  { version: 8, name: "trade_mirror_columns_v1", up: migrateTradeMirrorSchema },
  { version: 9, name: "unified_data_schema_v1", up: migrateUnifiedDataSchema },
  { version: 10, name: "backtest_native_schema_v1", up: migrateBacktestNativeSchema },
  { version: 11, name: "playbook_graph_schema_v1", up: migratePlaybookGraphSchema },
  { version: 12, name: "archive_lessons_schema_v1", up: migrateArchiveLessonsSchema },
  { version: 13, name: "holdings_schema_v1", up: createHoldingsSchema },
  { version: 14, name: "multi_board_tasks_github_v1", up: migrateMultiBoardTasksSchema },
  { version: 17, name: "tasks_github_sync_health_v1", up: migrateTasksGithubSyncHealthSchema },
  // columns_json was appended to v14 after some SaaS tenants already applied it.
  { version: 18, name: "ai_projects_columns_json_v1", up: migrateAiProjectsColumnsJson },
  { version: 19, name: "ai_projects_columns_json_backfill_v1", up: migrateAiProjectsColumnsJsonBackfill },
  { version: 20, name: "ai_secrets_agent_vault_v1", up: migrateAiSecretsAgentVault },
  { version: 21, name: "ai_secrets_owner_kind_v1", up: migrateAiSecretsOwnerKind },
  { version: 22, name: "wiki_workspace_schema_v1", up: migrateWikiWorkspaceSchema },
  { version: 23, name: "hooks_workspace_schema_v1", up: migrateHooksWorkspaceSchema },
  { version: 24, name: "platform_events_workspace_schema_v1", up: migratePlatformEventsWorkspaceSchema },
  { version: 25, name: "ai_chats_turn_state_v1", up: migrateAiChatsTurnStateSchema },
  {
    version: 26,
    name: "scaffold_domain_plugin_workflow_v1",
    up: migrateScaffoldDomainPluginWorkflow,
  },
  {
    version: 27,
    name: "scaffold_domain_plugin_workflow_ot_v2",
    up: migrateScaffoldDomainPluginWorkflowOtV2,
  },
  {
    version: 28,
    name: "scaffold_domain_plugin_workflow_dogfood_v3",
    up: migrateScaffoldDomainPluginWorkflowDogfoodV3,
  },
  {
    version: 29,
    name: "scaffold_domain_plugin_workflow_run_tools_v4",
    up: migrateScaffoldDomainPluginWorkflowRunToolsV4,
  },
  {
    version: 30,
    name: "scaffold_domain_plugin_ui_verify_v5",
    up: migrateScaffoldDomainPluginWorkflowUiVerifyV5,
  },
  {
    version: 31,
    name: "scaffold_domain_plugin_prefer_tools_v6",
    up: migrateScaffoldDomainPluginWorkflowPreferToolsV6,
  },
  {
    version: 32,
    name: "ai_chats_compaction_json_v1",
    up: migrateAiChatsCompactionJsonSchema,
  },
  {
    version: 33,
    name: "signup_opencode_console_workflow_v1",
    up: migrateSignupOpencodeConsoleWorkflow,
  },
  {
    version: 34,
    name: "fill_user_inference_workflows_v1",
    up: migrateFillUserInferenceWorkflows,
  },
  {
    version: 35,
    name: "ask_user_secure_signup_workflows_v1",
    up: migrateAskUserSecureSignupWorkflows,
  },
  {
    version: 36,
    name: "router_bench_workflows_v1",
    up: migrateRouterBenchWorkflows,
  },
  {
    version: 37,
    name: "mission_dogfood_workflows_v1",
    up: migrateMissionDogfoodWorkflows,
  },
  {
    version: 38,
    name: "autonomous_signup_free_inference_v1",
    up: migrateAutonomousSignupFreeInference,
  },
  {
    version: 39,
    name: "mission_browser_session_create_gate_v1",
    up: migrateMissionDogfoodWorkflows,
  },
  {
    version: 40,
    name: "shell_resource_ownership_v1",
    up: migrateShellResourceOwnership,
  },
  {
    version: 41,
    name: "shell_resource_categories_v1",
    up: migrateShellResourceCategories,
  },
  {
    version: 42,
    name: "shell_resource_order_v1",
    up: reorderShellResources,
  },
  {
    version: 43,
    name: "shell_marketplace_category_v1",
    up: migrateMarketplaceCategory,
  },
  {
    version: 44,
    name: "shell_resource_surfaces_v1",
    up: migrateShellResourceSurfaces,
  },
  {
    version: 45,
    name: "shell_resource_surfaces_final_v1",
    up: migrateShellResourceSurfacesFinal,
  },
  {
    version: 46,
    name: "shell_notifications_header_v1",
    up: migrateShellNotificationsInHeader,
  },
  {
    version: 47,
    name: "vault_surface_consolidation_v1",
    up: migrateVaultSurfaceConsolidation,
  },
  {
    version: 48,
    name: "chat_first_shell_tree_v1",
    up: migrateChatFirstShellTreeV48,
  },
  {
    version: 49,
    name: "plugin_contribution_registry_v1",
    up: migratePluginContributionRegistry,
  },
  {
    version: 50,
    name: "owner_based_shell_tree_v1",
    up: migrateOwnerBasedShellTreeV50,
  },
  {
    version: 51,
    name: "canvas_write_kind_v1",
    up: migrateCanvasWriteKindV51,
  },
  {
    version: 52,
    name: "scrub_plugin_contribution_cross_claims_v1",
    up: migrateScrubPluginContributionCrossClaims,
  },
  // v53 is registered via registerStructurePluginIdMigration() (structure_plugin_id_v1).
  // v54 is registered via registerAiResearchRunsMigration() (ai_research_runs_v1) - Train.
  {
    version: 55,
    name: "notebook_workspace_schema_v1",
    up: migrateNotebooksWorkspaceAndDirectory,
  },
  {
    version: 56,
    name: "notebooks_platform_move_v1",
    up: migrateNotebooksDirectoryV55,
  },
  {
    version: 57,
    name: "visitor_guide_attempts_v1",
    up: migrateVisitorGuideAttempts,
  },
  {
    version: 58,
    name: "notebooks_platform_parent_v1",
    up: migrateNotebooksDirectoryV55,
  },
  {
    version: 59,
    name: "rsi_autonomy_v1",
    up: migrateRsiAutonomy,
  },
] as const;

function migrateRsiAutonomy(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_rsi_runs (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      trigger TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT,
      proposal_count INTEGER NOT NULL DEFAULT 0,
      applied_count INTEGER NOT NULL DEFAULT 0,
      summary_json TEXT NOT NULL DEFAULT '{}',
      error TEXT,
      rolled_back_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_rsi_runs_started_idx
      ON ai_rsi_runs(started_at DESC);
    CREATE TABLE IF NOT EXISTS ai_rsi_capability_gaps (
      id TEXT PRIMARY KEY,
      feature TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      issue_number INTEGER,
      issue_url TEXT,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_rsi_capability_gaps_created_idx
      ON ai_rsi_capability_gaps(created_at DESC);
  `);
}

function migrateNotebooksWorkspaceAndDirectory(db: Database.Database): void {
  migrateNotebookWorkspaceSchema(db);
  migrateNotebooksDirectoryV55(db);
}

/** Visitor guide inferred-intent telemetry for RSI. */
function migrateVisitorGuideAttempts(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_visitor_guide_attempts (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      message TEXT NOT NULL,
      intent TEXT,
      resource TEXT,
      opened_resource TEXT,
      tools_json TEXT NOT NULL DEFAULT '[]',
      asked_choice INTEGER NOT NULL DEFAULT 0,
      explicit_request INTEGER NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL,
      model TEXT,
      provider TEXT,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_visitor_guide_attempts_created_idx
      ON ai_visitor_guide_attempts(created_at DESC);
    CREATE INDEX IF NOT EXISTS ai_visitor_guide_attempts_outcome_idx
      ON ai_visitor_guide_attempts(outcome, created_at DESC);
  `);
}

function migrateAiChatsTurnStateSchema(db: Database.Database): void {
  if (!tableExists(db, "ai_chats")) return;
  addColumn(db, "ai_chats", "turn_state_json", "TEXT");
}

/** Owner metadata for the shell resource tree, plus built-in owned surfaces. */
function migrateShellResourceOwnership(db: Database.Database): void {
  if (!tableExists(db, "structure_nodes")) return;
  addColumn(db, "structure_nodes", "owner_kind", "TEXT NOT NULL DEFAULT 'person'");
  addColumn(db, "structure_nodes", "owner_id", "TEXT");
  db.prepare(
    `UPDATE structure_nodes
        SET owner_kind='agent', owner_id=agent_id
      WHERE owner_kind='person' AND owner_id IS NULL AND agent_id IS NOT NULL AND TRIM(agent_id) <> ''`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET owner_id='self'
      WHERE owner_kind='person' AND owner_id IS NULL`
  ).run();
  seedShellResources(db);
}

function migrateAiChatsCompactionJsonSchema(db: Database.Database): void {
  if (!tableExists(db, "ai_chats")) return;
  addColumn(db, "ai_chats", "compaction_json", "TEXT");
}

/** One-shot seed for Scaffold domain plugin on new and existing tenants (#635). */
function migrateScaffoldDomainPluginWorkflow(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

/** Refresh scaffold-domain-plugin graph for ObjectType + openPluginDb prove path (#654). */
function migrateScaffoldDomainPluginWorkflowOtV2(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

/** Harden implement timeout / fail-loud copy for domain dogfood (#653). */
function migrateScaffoldDomainPluginWorkflowDogfoodV3(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

/** Re-seed after get_workflow_run / list_workflow_runs + implement fail-loud copy (#659). */
function migrateScaffoldDomainPluginWorkflowRunToolsV4(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

/** Re-seed prove for Welcome/page verify after domain install (#660). */
function migrateScaffoldDomainPluginWorkflowUiVerifyV5(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

/** Re-seed prove to prefer Install.tools / preferToolsHint (#670). */
function migrateScaffoldDomainPluginWorkflowPreferToolsV6(db: Database.Database): void {
  ensureScaffoldDomainPluginWorkflow(db);
}

function migrateWikiWorkspaceSchema(db: Database.Database): void {
  ensureWikiWorkspaceSchema(db);
}

function migrateHooksWorkspaceSchema(db: Database.Database): void {
  ensureHooksWorkspaceSchema(db);
}

function migratePlatformEventsWorkspaceSchema(db: Database.Database): void {
  ensurePlatformEventsWorkspaceSchema(db);
}

/** Personal multi-board Tasks + optional GitHub Project sync columns on ai_projects. */
function migrateMultiBoardTasksSchema(db: Database.Database): void {
  addColumn(db, "ai_projects", "archived_at", "TEXT");
  addColumn(db, "ai_projects", "github_project_node_id", "TEXT");
  addColumn(db, "ai_projects", "github_project_url", "TEXT");
  addColumn(db, "ai_projects", "github_status_map_json", "TEXT");
  addColumn(db, "ai_projects", "sync_enabled", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "ai_projects", "last_synced_at", "TEXT");
  addColumn(db, "ai_projects", "columns_json", "TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS ai_projects_user_idx ON ai_projects(user_id);
  `);
}

/** Sync health for GitHub Project poll + manual Sync (last error / in-progress lease). */
function migrateTasksGithubSyncHealthSchema(db: Database.Database): void {
  addColumn(db, "ai_projects", "last_sync_error", "TEXT");
  addColumn(db, "ai_projects", "sync_started_at", "TEXT");
  addColumn(db, "ai_projects", "last_sync_attempt_at", "TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS ai_projects_sync_enabled_idx
      ON ai_projects(sync_enabled) WHERE sync_enabled = 1;
  `);
}

/**
 * Ensure Status-column board layout storage exists on tenants that applied v14
 * before columns_json was added to that migration.
 */
function migrateAiProjectsColumnsJson(db: Database.Database): void {
  addColumn(db, "ai_projects", "columns_json", "TEXT");
}

/** Per-agent Vaults: nullable agent_id on ai_secrets; name unique per owner (#330 slice 1). */
function migrateAiSecretsAgentVault(db: Database.Database): void {
  addColumn(db, "ai_secrets", "agent_id", "TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS ai_secrets_agent_idx ON ai_secrets(agent_id);
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_personal_uq
      ON ai_secrets(name) WHERE agent_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_agent_uq
      ON ai_secrets(name, agent_id) WHERE agent_id IS NOT NULL;
  `);
}

/**
 * Three-vault model (#330 slice 2): owner_kind platform | user | agent.
 * NULL agent_id rows become platform; agent rows keep agent; known user secrets
 * (e.g. GitHub Projects OAuth) are reclassified to user.
 */
function migrateAiSecretsOwnerKind(db: Database.Database): void {
  addColumn(db, "ai_secrets", "owner_kind", "TEXT");
  db.exec(`
    UPDATE ai_secrets SET owner_kind = 'agent' WHERE agent_id IS NOT NULL;
    UPDATE ai_secrets
       SET owner_kind = 'platform'
     WHERE agent_id IS NULL
       AND (owner_kind IS NULL OR owner_kind = '');
  `);
  // GitHub Projects token lives in the Personal Vault, not Platform Vault.
  db.prepare(
    `UPDATE ai_secrets
        SET owner_kind = 'user'
      WHERE agent_id IS NULL
        AND (id = ? OR LOWER(name) = LOWER(?))`
  ).run("github-projects-oauth", "github_projects_oauth");
  db.exec(`
    DROP INDEX IF EXISTS ai_secrets_name_personal_uq;
    DROP INDEX IF EXISTS ai_secrets_name_agent_uq;
    CREATE INDEX IF NOT EXISTS ai_secrets_owner_kind_idx ON ai_secrets(owner_kind);
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_platform_uq
      ON ai_secrets(name) WHERE owner_kind = 'platform';
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_user_uq
      ON ai_secrets(name) WHERE owner_kind = 'user';
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_agent_uq
      ON ai_secrets(name, agent_id) WHERE owner_kind = 'agent';
  `);
}

/** Seed default columns_json for user boards that still lack a column layout. */
function migrateAiProjectsColumnsJsonBackfill(db: Database.Database): void {
  addColumn(db, "ai_projects", "columns_json", "TEXT");
  const defaults = JSON.stringify([
    { id: "backlog", name: "Backlog", sort_order: 0 },
    { id: "ready", name: "Ready", sort_order: 1 },
    { id: "in_progress", name: "In Progress", sort_order: 2 },
    { id: "review", name: "Review", sort_order: 3 },
    { id: "done", name: "Done", sort_order: 4 },
  ]);
  db.prepare(
    `UPDATE ai_projects SET columns_json=?
     WHERE user_id IS NOT NULL
       AND (columns_json IS NULL OR columns_json='')`
  ).run(defaults);
}

function migrateStructureObjectType(db: Database.Database): void {
  addColumn(db, "structure_nodes", "object_type", "TEXT");
}

function createHoldingsSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS holdings_connections (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'CAD',
      reference TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      external_id TEXT,
      balance REAL NOT NULL DEFAULT 0,
      balance_cad REAL NOT NULL DEFAULT 0,
      breakdown_json TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS holdings_connections_category
      ON holdings_connections(category);

    CREATE TABLE IF NOT EXISTS holdings_balance_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      connection_id TEXT NOT NULL,
      balance REAL NOT NULL,
      currency TEXT NOT NULL,
      balance_cad REAL NOT NULL,
      raw_json TEXT,
      as_of TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (connection_id) REFERENCES holdings_connections(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS holdings_snapshots_connection
      ON holdings_balance_snapshots(connection_id, as_of DESC);

    CREATE TABLE IF NOT EXISTS holdings_credentials (
      provider TEXT NOT NULL,
      name TEXT NOT NULL,
      value_encrypted TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (provider, name)
    );
  `);
}

function migrateArchiveLessonsSchema(_db: Database.Database): void {
  // Owned by the sierra plugin (ensureSierraSchema). Version kept for bookkeeping.
}

function migratePlaybookGraphSchema(db: Database.Database): void {
  if (!tableExists(db, "playbooks")) return;
  addColumn(db, "playbooks", "graph_json", "TEXT");
}

function migrateBacktestNativeSchema(db: Database.Database): void {
  // Owned by the sierra plugin. Version kept for bookkeeping on existing tenants.
  if (!tableExists(db, "backtest_runs")) return;
}

function migrateTradeMirrorSchema(db: Database.Database): void {
  // Owned by the sierra plugin. Version kept for bookkeeping on existing tenants.
  if (!tableExists(db, "sc_trades")) return;
}

function migrateUnifiedDataSchema(db: Database.Database): void {
  // Trading tables are owned by the sierra plugin.
  // This migration only creates core Intelligence schema.
  const addCol = (table: string, col: string, def: string) => {
    if (!tableExists(db, table)) return;
    addColumn(db, table, col, def);
  };

  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_chats (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'New chat',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (chat_id) REFERENCES ai_chats(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS ai_messages_chat_idx ON ai_messages(chat_id, created_at);

    CREATE TABLE IF NOT EXISTS ai_memories (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL DEFAULT 'global',
      chat_id TEXT,
      text TEXT NOT NULL,
      category TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_memories_scope ON ai_memories(scope, enabled);

    CREATE TABLE IF NOT EXISTS ai_prompt_flow (
      id TEXT PRIMARY KEY DEFAULT 'default',
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_rule_state (
      rule_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      priority_override INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_skill_state (
      skill_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_adapters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      description TEXT,
      domain TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      default_scale REAL NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT,
      path TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_training_jobs (
      id TEXT PRIMARY KEY,
      adapter_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      config_json TEXT NOT NULL,
      log TEXT NOT NULL DEFAULT '',
      progress REAL NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ai_research_runs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      program_skill_id TEXT,
      sandbox_root TEXT,
      budget_seconds INTEGER NOT NULL DEFAULT 600,
      metric_name TEXT NOT NULL DEFAULT 'val_loss',
      metric_direction TEXT NOT NULL DEFAULT 'lower',
      best_metric REAL,
      linked_job_ids_json TEXT NOT NULL DEFAULT '[]',
      artifact_paths_json TEXT NOT NULL DEFAULT '[]',
      iterations_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_research_runs_status_idx
      ON ai_research_runs(status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS ai_workflows (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_schedules (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      cron_expr TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'America/Denver',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_prompt_queue (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      priority INTEGER NOT NULL DEFAULT 0,
      workflow_id TEXT,
      adapter_ids_json TEXT,
      prompt TEXT,
      context_json TEXT,
      result_json TEXT,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_prompt_queue_status ON ai_prompt_queue(status, priority DESC, created_at ASC);

    CREATE TABLE IF NOT EXISTS ai_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_project_columns (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES ai_projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_project_cards (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      column_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      linked_chat_id TEXT,
      linked_workflow_id TEXT,
      tags_json TEXT,
      due_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES ai_projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_card_comments (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL,
      author TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_card_comments_card_idx ON ai_card_comments(card_id, created_at);

    CREATE TABLE IF NOT EXISTS ai_workflow_comments (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      author TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_workflow_comments_wf_idx ON ai_workflow_comments(workflow_id, created_at);

    CREATE TABLE IF NOT EXISTS ai_workflow_runs (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      trigger_input TEXT,
      state_json TEXT NOT NULL DEFAULT '{}',
      awaiting_node_id TEXT,
      card_id TEXT,
      result_json TEXT,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_workflow_runs_status ON ai_workflow_runs(status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS ai_calendar_events (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL DEFAULT 'intelligence',
      kind TEXT NOT NULL DEFAULT 'event',
      title TEXT NOT NULL,
      description TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT,
      all_day INTEGER NOT NULL DEFAULT 0,
      location TEXT,
      linked_card_id TEXT,
      linked_run_id TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_calendar_events_agent_idx ON ai_calendar_events(agent_id, start_at);
  `);

  // Per-agent sandbox isolation: memory, rules/skills enable state, and
  // artifact metadata are scoped to a single agent. Content for rules/skills
  // still lives in the shared repo data dir; only the enable/disable state is
  // per-agent. Existing global rows are backfilled to the root 'intelligence'.
  // Multi-tenant background workers: queue rows carry the tenant whose DB the
  // job runs against. Legacy rows (NULL) are treated as the operator tenant by
  // the worker. Per-user scoping: chats/messages record their authoring user.
  addCol("ai_prompt_queue", "tenant_id", "TEXT");
  addCol("ai_chats", "user_id", "TEXT");
  addCol("ai_messages", "user_id", "TEXT");
  addCol("ai_chats", "distilled_at", "TEXT");
  addCol("ai_chats", "distill_msg_count", "INTEGER");
  addCol("ai_chats", "turn_state_json", "TEXT");
  addCol("ai_chats", "compaction_json", "TEXT");
  addCol("ai_chats", "agent_id", "TEXT");

  addCol("ai_memories", "agent_id", "TEXT");
  // Memory engine: 'active' memories are injected into prompts; 'pending' ones
  // await user approval (approval mode). Existing rows default to 'active'.
  addCol("ai_memories", "status", "TEXT NOT NULL DEFAULT 'active'");
  // Semantic RAG: L2-normalized embedding stored as a little-endian f32 BLOB so
  // semantic (cosine) retrieval can run in-process. NULL until backfilled by
  // the embedder; retrieval falls back to recency when absent.
  addCol("ai_memories", "embedding", "BLOB");
  addCol("ai_memories", "embedding_dim", "INTEGER");
  addCol("ai_memories", "pack_id", "TEXT");
  addCol("ai_prompt_flow", "name", "TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_knowledge_packs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_knowledge_packs_name_idx ON ai_knowledge_packs(name);
  `);
  db.prepare(`UPDATE ai_memories SET agent_id = 'intelligence' WHERE agent_id IS NULL`).run();

  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_agent_rule_state (
      agent_id TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      priority_override INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (agent_id, rule_id)
    );

    CREATE TABLE IF NOT EXISTS ai_agent_skill_state (
      agent_id TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (agent_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS ai_rule_provisioning (
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      origin TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (scope_type, scope_id, rule_id)
    );

    CREATE TABLE IF NOT EXISTS ai_context_profiles (
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      profile_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (scope_type, scope_id)
    );

    CREATE TABLE IF NOT EXISTS ai_artifacts (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'file',
      mime_type TEXT,
      path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      description TEXT,
      source TEXT NOT NULL DEFAULT 'agent',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_artifacts_agent_idx ON ai_artifacts(agent_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS ai_reflection_proposals (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      target_id TEXT,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_reflection_proposals_agent_idx
      ON ai_reflection_proposals(agent_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_visitor_guide_attempts (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      message TEXT NOT NULL,
      intent TEXT,
      resource TEXT,
      opened_resource TEXT,
      tools_json TEXT NOT NULL DEFAULT '[]',
      asked_choice INTEGER NOT NULL DEFAULT 0,
      explicit_request INTEGER NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL,
      model TEXT,
      provider TEXT,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_visitor_guide_attempts_created_idx
      ON ai_visitor_guide_attempts(created_at DESC);
    CREATE INDEX IF NOT EXISTS ai_visitor_guide_attempts_outcome_idx
      ON ai_visitor_guide_attempts(outcome, created_at DESC);
  `);

  // Self-authoring: skills/rules drafted by reflection land in 'pending' and
  // are excluded from prompt assembly until approved (mirrors ai_memories.status).
  // Existing per-agent state rows default to 'active'.
  addCol("ai_agent_skill_state", "status", "TEXT NOT NULL DEFAULT 'active'");
  addCol("ai_agent_rule_state", "status", "TEXT NOT NULL DEFAULT 'active'");

  // Copy legacy global rule/skill enable state into the root agent's per-agent
  // tables on first run so Intelligence keeps its current toggles. Never overwrites
  // existing per-agent rows.
  db.prepare(
    `INSERT OR IGNORE INTO ai_agent_rule_state (agent_id, rule_id, enabled, priority_override, updated_at)
       SELECT 'intelligence', rule_id, enabled, priority_override, updated_at FROM ai_rule_state`
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO ai_agent_skill_state (agent_id, skill_id, enabled, last_used_at, updated_at)
       SELECT 'intelligence', skill_id, enabled, last_used_at, updated_at FROM ai_skill_state`
  ).run();

  // Seed default project + columns if empty
  const proj = db.prepare(`SELECT id FROM ai_projects LIMIT 1`).get();
  if (!proj) {
      db.prepare(`INSERT INTO ai_projects (id, name) VALUES ('default', 'Intelligence Projects')`).run();
      const cols = [
        ["backlog", "Backlog", 0],
        ["ready", "Ready", 1],
        ["in_progress", "In Progress", 2],
        ["review", "Review", 3],
        ["done", "Done", 4],
      ] as const;
      for (const [id, name, order] of cols) {
        db.prepare(
          `INSERT INTO ai_project_columns (id, project_id, name, sort_order) VALUES (?, 'default', ?, ?)`
        ).run(id, name, order);
      }
  }

  addCol("ai_project_cards", "prompt", "TEXT");
  addCol("ai_project_cards", "context_json", "TEXT");
  addCol("ai_project_cards", "priority", "INTEGER NOT NULL DEFAULT 2");
  addCol("ai_project_cards", "parent_card_id", "TEXT");
  addCol("ai_project_cards", "status", "TEXT");
  addCol("ai_project_cards", "assigned_agent_id", "TEXT");

  // Audit-log categorization for card comments (e.g. 'note' | 'action' |
  // 'result' | 'issue'). Existing rows default to NULL → treated as 'note'.
  addCol("ai_card_comments", "kind", "TEXT");

  // Optional run timing columns surfaced on the per-agent calendar timeline.
  addCol("ai_workflow_runs", "started_at", "TEXT");
  addCol("ai_workflow_runs", "finished_at", "TEXT");

  // Per-agent ownership: workflows and projects belong to a single agent.
  // Existing global rows are backfilled to the root 'intelligence' agent so the
  // current board / workflows continue to appear under Intelligence.
  addCol("ai_workflows", "agent_id", "TEXT");
  addCol("ai_projects", "agent_id", "TEXT");
  // Per-user personal calendar/tasks (scoped by user_id in owner workspace tenant DB).
  addCol("ai_calendar_events", "user_id", "TEXT");
  addCol("ai_projects", "user_id", "TEXT");
  addCol("ai_projects", "archived_at", "TEXT");
  addCol("ai_projects", "github_project_node_id", "TEXT");
  addCol("ai_projects", "github_project_url", "TEXT");
  addCol("ai_projects", "github_status_map_json", "TEXT");
  addCol("ai_projects", "sync_enabled", "INTEGER NOT NULL DEFAULT 0");
  addCol("ai_projects", "last_synced_at", "TEXT");
  addCol("ai_projects", "columns_json", "TEXT");
  addCol("ai_projects", "last_sync_error", "TEXT");
  addCol("ai_projects", "sync_started_at", "TEXT");
  addCol("ai_projects", "last_sync_attempt_at", "TEXT");
  db.exec(`
      CREATE INDEX IF NOT EXISTS ai_calendar_events_user_idx
        ON ai_calendar_events(user_id, start_at);
      CREATE INDEX IF NOT EXISTS ai_projects_user_idx
        ON ai_projects(user_id);
      CREATE INDEX IF NOT EXISTS ai_projects_sync_enabled_idx
        ON ai_projects(sync_enabled) WHERE sync_enabled = 1;
    `);
  db.prepare(`UPDATE ai_workflows SET agent_id = 'intelligence' WHERE agent_id IS NULL`).run();
  db.prepare(`UPDATE ai_projects SET agent_id = 'intelligence' WHERE agent_id IS NULL AND user_id IS NULL`).run();

  // Seed ATR after agent_id exists so Automations list filters include it.
  // Scaffold domain plugin is seeded by boot migration v26 (not here): appending
  // seeds to this already-applied migration would skip existing Cloud tenants.
  const existing = db
    .prepare(`SELECT id FROM ai_workflows WHERE id = 'autonomous-task-runner'`)
    .get();
  if (!existing) {
    db.prepare(
      `INSERT INTO ai_workflows (id, agent_id, name, config_json, enabled)
       VALUES ('autonomous-task-runner', 'intelligence', 'Autonomous Task Runner', ?, 1)`
    ).run(JSON.stringify(AUTONOMOUS_TASK_RUNNER_GRAPH));
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      icon TEXT,
      backend TEXT NOT NULL DEFAULT 'local',
      enabled INTEGER NOT NULL DEFAULT 1,
      is_template INTEGER NOT NULL DEFAULT 0,
      system_prompt TEXT NOT NULL,
      sampling_json TEXT NOT NULL DEFAULT '{}',
      thinking_json TEXT NOT NULL DEFAULT '{}',
      tool_allow_json TEXT,
      auto_approve_json TEXT NOT NULL DEFAULT '[]',
      model_path TEXT,
      adapter_ids_json TEXT NOT NULL DEFAULT '[]',
      config_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_secrets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      agent_id TEXT,
      owner_kind TEXT NOT NULL DEFAULT 'platform'
        CHECK (owner_kind IN ('platform', 'user', 'agent')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        (owner_kind = 'agent' AND agent_id IS NOT NULL)
        OR (owner_kind IN ('platform', 'user') AND agent_id IS NULL)
      )
    );
    CREATE INDEX IF NOT EXISTS ai_secrets_agent_idx ON ai_secrets(agent_id);
    CREATE INDEX IF NOT EXISTS ai_secrets_owner_kind_idx ON ai_secrets(owner_kind);
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_platform_uq
      ON ai_secrets(name) WHERE owner_kind = 'platform';
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_user_uq
      ON ai_secrets(name) WHERE owner_kind = 'user';
    CREATE UNIQUE INDEX IF NOT EXISTS ai_secrets_name_agent_uq
      ON ai_secrets(name, agent_id) WHERE owner_kind = 'agent';

    CREATE TABLE IF NOT EXISTS ai_agent_accounts (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      provider TEXT,
      provider_user_id TEXT,
      email TEXT,
      display_name TEXT,
      avatar_url TEXT,
      access_token TEXT,
      refresh_token TEXT,
      scopes_json TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_agent_accounts_agent
      ON ai_agent_accounts(agent_id, status);

    CREATE TABLE IF NOT EXISTS ai_agent_assignments (
      scope_type TEXT NOT NULL,
      scope_id   TEXT NOT NULL,
      agent_id   TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (scope_type, scope_id)
    );

    CREATE TABLE IF NOT EXISTS platform_action_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL,
      action TEXT NOT NULL,
      scope TEXT,
      payload_hash TEXT,
      result TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS platform_action_log_by_ts
      ON platform_action_log(created_at DESC);

    CREATE TABLE IF NOT EXISTS kernel_action_idempotency (
      key TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      object_type TEXT NOT NULL,
      record_id TEXT NOT NULL,
      action_name TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      result_json TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (key, actor_id, object_type, record_id, action_name)
    );

    -- Tenant-owned half of cross-database marketplace clone acquisitions.
    -- The import receipt, audit row, and outbox event commit with the import.
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_imports (
      operation_id TEXT PRIMARY KEY,
      buyer_tenant_id TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      imported_kind TEXT NOT NULL,
      imported_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_audit (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      owner_database TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_outbox (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS kernel_operation_runs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT,
      actor_id TEXT NOT NULL,
      object_type TEXT NOT NULL,
      record_id TEXT,
      action_name TEXT NOT NULL,
      status TEXT NOT NULL,
      progress REAL,
      result_json TEXT,
      error_code TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS kernel_operation_runs_status
      ON kernel_operation_runs(status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS bank_ledger_entries (
      id TEXT PRIMARY KEY,
      category TEXT,
      label TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      source TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS bank_ledger_by_recorded
      ON bank_ledger_entries(recorded_at DESC);
  `);

  // Publisher release submissions (#445): local status/metrics for ship-from-GodMode.
  // Distinct from Cloud consumer poller tables in core-db (releases / installation_update_state).
  db.exec(`
    CREATE TABLE IF NOT EXISTS publisher_release_submissions (
      id TEXT PRIMARY KEY,
      target TEXT NOT NULL DEFAULT 'github_releases',
      owner TEXT NOT NULL,
      repo TEXT NOT NULL,
      tag TEXT NOT NULL,
      title TEXT,
      status TEXT NOT NULL,
      github_release_id INTEGER,
      html_url TEXT,
      download_count INTEGER NOT NULL DEFAULT 0,
      metrics_json TEXT,
      staged_payload_json TEXT,
      error TEXT,
      support_ticket_id TEXT,
      task_card_id TEXT,
      created_by_agent_id TEXT,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS publisher_release_submissions_by_updated
      ON publisher_release_submissions(updated_at DESC);
    CREATE INDEX IF NOT EXISTS publisher_release_submissions_by_repo
      ON publisher_release_submissions(owner, repo, updated_at DESC);
  `);

  // Platform Builder role on each assignment: viewer | editor | owner. Existing
  // rows predate roles and default to 'owner' (the historical de-facto behavior
  // where an assigned agent fully owned its scope).
  addCol("ai_agent_assignments", "role", "TEXT NOT NULL DEFAULT 'owner'");

  // Org-chart hierarchy: an agent can report to a parent agent and belong to a
  // named team. Existing rows leave both NULL (everything reports to intelligence).
  addCol("ai_agents", "parent_id", "TEXT");
  addCol("ai_agents", "team", "TEXT");

  migrateRootAgentMoneyAiToIntelligence(db);
  seedIntelligenceAgent(db);
  removeDeprecatedBuiltinAgents(db);
  ensureAgentPrincipalDefaults(db);
  ensureIntelligenceDescription(db);
  ensureIntelligenceCodeAccess(db);
  ensureIntelligenceLocalBackendWhenExternalLlm(db);
  ensureSpecialistCodeAccess(db);
  ensureAgentReflectionDefaults(db);
  ensureAgentAutoApproveDefaults(db);
  ensureAgentDescriptions(db);
  ensureAutonomousTaskRunnerSchedule(db);
  ensureLlmAutoStartIfModelSet(db);

  addCol("ai_artifacts", "content", "TEXT");
  addCol("ai_memories", "embedding_model", "TEXT");
  addCol("ai_memories", "valid_from", "TEXT");
  addCol("ai_memories", "valid_until", "TEXT");

  db.exec(`
    CREATE INDEX IF NOT EXISTS ai_project_cards_by_project
      ON ai_project_cards(project_id, sort_order);
    CREATE INDEX IF NOT EXISTS ai_project_cards_by_column
      ON ai_project_cards(column_id, sort_order);
    CREATE INDEX IF NOT EXISTS ai_project_cards_by_parent
      ON ai_project_cards(parent_card_id, sort_order);
    CREATE INDEX IF NOT EXISTS ai_project_cards_by_agent_due
      ON ai_project_cards(assigned_agent_id, due_at);
  `);

  // Legacy trading column backfills — only when sierra plugin tables already exist.
  if (tableExists(db, "sc_positions")) {
    addCol("sc_positions", "position_key", "TEXT");
    addCol("sc_positions", "source_dtc", "INTEGER NOT NULL DEFAULT 0");
    addCol("sc_positions", "source_acsil", "INTEGER NOT NULL DEFAULT 0");
    db.prepare(
      `UPDATE sc_positions SET position_key = playbook_id WHERE position_key IS NULL`
    ).run();
    db.prepare(`UPDATE sc_positions SET source_acsil = 1`).run();
  }
  if (tableExists(db, "sc_fills")) {
    db.prepare(`UPDATE sc_fills SET source_acsil = 1 WHERE source = 'acsil'`).run();
  }
  if (tableExists(db, "sc_trades")) {
    db.prepare(`UPDATE sc_trades SET source_acsil = 1 WHERE source = 'acsil'`).run();
  }

  const fkViolations = runForeignKeyCheck(db);
  if (fkViolations.length > 0) {
    console.warn(`[db] foreign_key_check: ${fkViolations.length} violation(s) — keeping foreign_keys OFF`);
    for (const v of fkViolations.slice(0, 5)) console.warn(`  ${v}`);
  }
}

function ensureAutonomousTaskRunnerSchedule(db: AppDatabase): void {
  const wf = db
    .prepare(`SELECT id FROM ai_workflows WHERE id = 'autonomous-task-runner'`)
    .get();
  if (!wf) return;
  const existing = db
    .prepare(`SELECT id FROM ai_schedules WHERE workflow_id = 'autonomous-task-runner' LIMIT 1`)
    .get();
  if (existing) return;
  db.prepare(
    `INSERT INTO ai_schedules (id, workflow_id, cron_expr, timezone, enabled)
     VALUES (?, 'autonomous-task-runner', '*/30 * * * *', 'America/Denver', 1)`
  ).run(uuidv4());
}

function ensureLlmAutoStartIfModelSet(db: AppDatabase): void {
  const model = db
    .prepare(`SELECT value FROM ai_settings WHERE key = 'activeModelPath'`)
    .get() as { value: string } | undefined;
  if (!model?.value?.trim()) return;
  const auto = db
    .prepare(`SELECT value FROM ai_settings WHERE key = 'autoStart'`)
    .get() as { value: string } | undefined;
  if (auto?.value === "true") return;
  db.prepare(
    `INSERT INTO ai_settings (key, value, updated_at) VALUES ('autoStart', 'true', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = 'true', updated_at = datetime('now')`
  ).run();
}

/** Legacy single-file open (used for migration seed from platform.db). */
export function initDb(): Database.Database {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const db = new Database(config.dbPath);
  configureDbPragmas(db);
  logDbConfig(db);
  migrateTenantDb(db);
  return db;
}

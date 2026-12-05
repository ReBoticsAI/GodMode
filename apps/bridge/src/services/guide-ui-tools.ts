/**
 * Welcome-guide UI tools: least-privilege surfaces Intelligence can open
 * during signup-guide / orientation chat (Graph focus + floating windows).
 *
 * Client applies `uiAction` from tool results via the same godmode:open-* /
 * focus events Graph CTAs already use.
 */

import {
  SUPPORT_JOB1_OPTIONS,
  SUPPORT_JOB1_QUESTION,
  SUPPORT_JOB1_WHY,
} from "./support-intake.js";

export type GraphTourStop = {
  nodeId: string;
  label: string;
  say: string;
};

export type SecureBlockerKind =
  | "captcha"
  | "email_verify"
  | "otp"
  | "login"
  | "api_key_paste"
  | "other";

export type SecureCaptureField = {
  id: string;
  label: string;
  inputType: "password" | "text" | "otp";
  /**
   * Where the value is written (never into chat history):
   * - connect:<provider> → account-scope ProviderCredential
   * - admin:<key> → GodMode Inference Admin supply (typed + registry bag ids, e.g. openrouter|opencode_console)
   * - vault:<ownerKind>:<name> → VaultSecret (platform|user|agent)
   */
  destination: string;
  placeholder?: string;
};

export type GuideUiAction =
  | {
      type: "open_surface";
      tab: string;
      vault?: string;
      sub?: string;
      label: string;
    }
  | {
      type: "open_public_resource";
      resourceId: string;
      label: string;
    }
  | { type: "focus_node"; nodeId: string; label: string }
  | { type: "graph_tour"; dwellMs: number; stops: GraphTourStop[] }
  | {
      type: "guide_choice";
      question: string;
      why: string;
      options: Array<{ id: string; label: string }>;
    }
  | {
      type: "user_secure_capture";
      reason: string;
      blockerKind: SecureBlockerKind;
      surface?: "browser" | "computer";
      sessionId?: string;
      fields: SecureCaptureField[];
      choices: Array<{ id: string; label: string }>;
    };

/** How long the Graph stays on one tour stop before moving. */
export const GRAPH_TOUR_DWELL_MS = 10_000;
export const GRAPH_TOUR_MAX_STOPS = 6;

/** Tools allowed when signup-guide / first-key guide mode is active. */
export const SIGNUP_GUIDE_TOOL_ALLOW = [
  "open_guide_surface",
  "open_public_resource",
  "focus_graph_node",
  "play_graph_tour",
  "ask_guide_choice",
  "ask_user_choice",
  "ask_user_secure",
  "read_wiki_page",
  "use_skill",
  "browser_session_create",
  "browser_session_list",
  "browser_session_close",
  "browser_navigate",
  "browser_click",
  "browser_type",
  "browser_select",
  "browser_screenshot",
  "browser_snapshot",
  "browser_session_pause",
  "browser_session_takeover",
  "browser_session_resume",
  "todo_write",
] as const;

export type SignupGuideToolName = (typeof SIGNUP_GUIDE_TOOL_ALLOW)[number];

const SIGNUP_GUIDE_TOOL_SET = new Set<string>(SIGNUP_GUIDE_TOOL_ALLOW);

export function isSignupGuideToolName(name: string): boolean {
  return SIGNUP_GUIDE_TOOL_SET.has(name);
}

/** Public marketing pages Intelligence may show in the right sidebar. */
export const GUIDE_PUBLIC_RESOURCES = [
  { id: "site:overview", label: "Overview" },
  { id: "site:features", label: "Features" },
  { id: "site:marketplace", label: "Marketplace" },
  { id: "site:pricing", label: "Pricing" },
  { id: "site:downloads", label: "Downloads" },
  { id: "site:security", label: "Security" },
  { id: "site:contact", label: "Contact" },
] as const;

export function resolvePublicResource(input: string):
  | { ok: true; message: string; uiAction: GuideUiAction }
  | { ok: false; error: string } {
  const raw = input.trim();
  if (!raw) {
    return { ok: false, error: "resourceId is required." };
  }
  if (raw.startsWith("site:features:")) {
    return {
      ok: true,
      message: "Opened the feature page in the right sidebar.",
      uiAction: {
        type: "open_public_resource",
        resourceId: raw,
        label: "Feature",
      },
    };
  }
  const found = GUIDE_PUBLIC_RESOURCES.find(
    (item) =>
      item.id === raw || item.label.toLowerCase() === raw.toLowerCase()
  );
  if (!found) {
    return {
      ok: false,
      error: `Unknown public resource "${raw}". Use one of: ${GUIDE_PUBLIC_RESOURCES.map((item) => item.id).join(", ")}.`,
    };
  }
  return {
    ok: true,
    message: `Opened ${found.label} in the right sidebar.`,
    uiAction: {
      type: "open_public_resource",
      resourceId: found.id,
      label: found.label,
    },
  };
}

/** Drop non-guide schemas for a trial welcome-guide turn. */
export function filterSchemasForSignupGuide<
  T extends { function: { name: string } },
>(schemas: T[]): T[] {
  return schemas.filter((s) => isSignupGuideToolName(s.function.name));
}

type GuideSurfaceDef = {
  id: string;
  aliases: string[];
  label: string;
  action: GuideUiAction;
  description: string;
};

/**
 * Allowlisted destinations the model may open. Keep this list small and
 * onboarding-oriented; do not expose Admin / coding / marketplace here.
 */
export const GUIDE_SURFACES: readonly GuideSurfaceDef[] = [
  {
    id: "godmode_inference",
    aliases: [
      "inference",
      "buy inference",
      "buy more",
      "pricing",
      "packs",
      "subscription",
      "subscriptions",
      "godmode inference",
    ],
    label: "GodMode Inference (buy more)",
    description:
      "Vault → Inference → GodMode packs and subscriptions (live prices).",
    action: {
      type: "open_surface",
      tab: "platform-vault",
      vault: "inference",
      sub: "godmode",
      label: "GodMode Inference (buy more)",
    },
  },
  {
    id: "supported_byok",
    aliases: [
      "byok",
      "supported",
      "paste key",
      "deepseek",
      "z.ai",
      "zai",
      "qwen",
      "connect key",
    ],
    label: "Supported BYOK keys",
    description:
      "Vault → Inference → Supported (paste DeepSeek / Z.AI / Qwen keys).",
    action: {
      type: "open_surface",
      tab: "platform-vault",
      vault: "inference",
      sub: "supported",
      label: "Supported BYOK keys",
    },
  },
  {
    id: "platform_vault",
    aliases: ["platform vault", "cloud vault", "account vault"],
    label: "Vault",
    description: "Account secrets, inference keys, and GodMode Cloud settings.",
    action: {
      type: "open_surface",
      tab: "platform-vault",
      label: "Vault",
    },
  },
  {
    id: "personal_vault",
    aliases: ["personal vault", "user vault", "vault"],
    label: "Vault",
    description: "Your Vault (subscriptions, connections, wallets, and secrets).",
    action: {
      type: "open_surface",
      tab: "personal-vault",
      label: "Vault",
    },
  },
  {
    id: "bank",
    aliases: ["bank", "wallet", "credits"],
    label: "Bank",
    description: "Bank / credits surface on the Graph.",
    action: { type: "open_surface", tab: "bank", label: "Bank" },
  },
  {
    id: "wiki",
    aliases: ["wiki", "docs", "documentation"],
    label: "Wiki",
    description: "Hub Wiki knowledge base.",
    action: { type: "open_surface", tab: "wiki", label: "Wiki" },
  },
  {
    id: "intelligence_chat",
    aliases: ["chat", "intelligence chat", "ask intelligence"],
    label: "Intelligence chat",
    description: "Focus Intelligence and keep the chat panel open.",
    action: {
      type: "open_surface",
      tab: "chat",
      label: "Intelligence chat",
    },
  },
] as const;

type GuideNodeDef = {
  id: string;
  aliases: string[];
  label: string;
  nodeId: string;
};

export const GUIDE_GRAPH_NODES: readonly GuideNodeDef[] = [
  {
    id: "you",
    aliases: ["you", "me", "user", "profile"],
    label: "You",
    nodeId: "hub:you",
  },
  {
    id: "hub",
    aliases: ["hub", "heart"],
    label: "Hub",
    nodeId: "hub:heart",
  },
  {
    id: "intelligence",
    aliases: ["intelligence", "ai", "assistant"],
    label: "Intelligence",
    nodeId: "hub:intelligence",
  },
  {
    id: "platform_vault",
    aliases: ["platform vault", "cloud vault", "account vault"],
    label: "Vault",
    nodeId: "hub:vault-you",
  },
  {
    id: "personal_vault",
    aliases: ["personal vault", "user vault", "vault"],
    label: "Vault",
    nodeId: "hub:vault-you",
  },
  {
    id: "bank",
    aliases: ["bank"],
    label: "Bank",
    nodeId: "hub:bank-you",
  },
  {
    id: "wiki",
    aliases: ["wiki"],
    label: "Wiki",
    nodeId: "hub:wiki",
  },
  {
    id: "workspaces",
    aliases: ["workspaces", "workspace"],
    label: "Workspaces",
    nodeId: "hub:workspace",
  },
  {
    id: "marketplace",
    aliases: ["marketplace", "market", "sell"],
    label: "Marketplace",
    nodeId: "hub:marketplace",
  },
] as const;

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function matchByIdOrAlias<T extends { id: string; aliases: string[] }>(
  list: readonly T[],
  raw: string
): T | undefined {
  const q = norm(raw);
  if (!q) return undefined;
  const exact = list.find(
    (item) =>
      norm(item.id) === q || item.aliases.some((a) => norm(a) === q)
  );
  if (exact) return exact;
  // Prefer longest alias contained in the query (e.g. "buy more inference").
  let best: T | undefined;
  let bestLen = 0;
  for (const item of list) {
    for (const a of [item.id, ...item.aliases]) {
      const n = norm(a);
      if (n.length >= 3 && q.includes(n) && n.length > bestLen) {
        best = item;
        bestLen = n.length;
      }
    }
  }
  return best;
}

export const GUIDE_NEXT_QUESTION = "How do you want to move forward?";

export const GUIDE_NEXT_WHY =
  "Local with Inference keeps GodMode on your computer and adds the models. Cloud with Inference hosts the workspace and the models, so you are not running it on this machine. Inference alone is the model supply. Cloud alone is the hosted workspace. Seller is how a local install sells on marketplace.";

export const GUIDE_NEXT_OPTIONS = [
  { id: "download", label: "Download for my computer" },
  { id: "inference", label: "GodMode Inference" },
  { id: "cloud", label: "GodMode Cloud" },
  { id: "cloud_inference", label: "Cloud with Inference" },
  { id: "seller", label: "GodMode Seller" },
] as const;

export function resolveGuideChoice(): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
} {
  return {
    ok: true,
    uiAction: {
      type: "guide_choice",
      question: GUIDE_NEXT_QUESTION,
      why: GUIDE_NEXT_WHY,
      options: GUIDE_NEXT_OPTIONS.map((option) => ({ ...option })),
    },
    message:
      "Choice buttons are on screen. Do not repeat the options or write a signup paragraph.",
  };
}

/** @deprecated Prefer SUPPORT_JOB1_* from support-intake. Kept for older prompts. */
export const CONTRIBUTE_CORE_FIX_OPTIONS = [
  {
    id: "yes_offer_pr",
    label: "Yes, offer a fix as a pull request",
  },
  { id: "no_thanks", label: "No thanks" },
] as const;

/** @deprecated Prefer SUPPORT_JOB1_QUESTION. */
export const CONTRIBUTE_CORE_FIX_QUESTION = SUPPORT_JOB1_QUESTION;

/** @deprecated Prefer SUPPORT_JOB1_WHY. */
export const CONTRIBUTE_CORE_FIX_WHY = SUPPORT_JOB1_WHY;

export {
  SUPPORT_JOB1_OPTIONS,
  SUPPORT_JOB1_QUESTION,
  SUPPORT_JOB1_WHY,
} from "./support-intake.js";

/**
 * Mid-chat choice buttons (guide_choice UI). Default is Support job 1:
 * Log bug vs Hand off to coding subagent (before report_platform_issue).
 * Pass explicit options for any other Yes/No / multi-option prompt.
 */
export function resolveUserChoice(opts: {
  question: string;
  why?: string;
  options?: Array<{ id: string; label: string }>;
}): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
} | {
  ok: false;
  error: string;
} {
  const question = String(opts.question ?? "").trim();
  if (!question) {
    return { ok: false, error: "question is required" };
  }
  const rawOptions = Array.isArray(opts.options) ? opts.options : [];
  const options: Array<{ id: string; label: string }> = [];
  for (const item of rawOptions) {
    const id = String(item?.id ?? "").trim();
    const label = String(item?.label ?? "").trim();
    if (!id || !label) continue;
    options.push({ id, label });
  }
  if (options.length === 0) {
    options.push(...SUPPORT_JOB1_OPTIONS.map((o) => ({ ...o })));
  }
  if (options.length < 2) {
    return { ok: false, error: "Provide at least two options with id and label" };
  }
  const why = String(opts.why ?? "").trim();
  return {
    ok: true,
    uiAction: {
      type: "guide_choice",
      question,
      why,
      options,
    },
    message:
      "Choice buttons are on screen. Wait for the user to pick one. Do not repeat the options as a paragraph.",
  };
}

const SECURE_BLOCKER_KINDS = new Set<string>([
  "captcha",
  "email_verify",
  "otp",
  "login",
  "api_key_paste",
  "other",
]);

const SECURE_INPUT_TYPES = new Set<string>(["password", "text", "otp"]);

const CONNECT_DEST_RE = /^connect:[a-z0-9_:-]+$/i;
/** Typed Admin keys plus registry bag provider ids (no Zen for new destinations). */
const ADMIN_DEST_RE =
  /^admin:(openrouter|groq|google_ai|deepseek|zai|zai_coding|dashscope|opencode_console|opencode_go|cerebras|sambanova|mistral|nvidia_nim|cloudflare|cohere|huggingface|ollama_cloud|together|fireworks|kilo|pollinations|llm7|ovh|routeway|siliconflow)$/i;
const VAULT_DEST_RE = /^vault:(platform|user|agent):[A-Za-z0-9_./-]{1,120}$/;

export function isValidSecureDestination(destination: string): boolean {
  const d = destination.trim();
  return CONNECT_DEST_RE.test(d) || ADMIN_DEST_RE.test(d) || VAULT_DEST_RE.test(d);
}

/**
 * Mid-chat secure capture card for Browser/Computer human gates.
 * Secrets never belong in the model reply; the client posts to Vault/Connect.
 */
export function resolveUserSecure(opts: {
  reason: string;
  blockerKind?: string;
  surface?: string;
  sessionId?: string;
  fields?: unknown;
  choices?: unknown;
}): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
  /** When set, executor should pause or hand Drive for this session before returning. */
  sessionPause?: {
    surface: "browser" | "computer";
    sessionId: string;
    mode: "paused" | "human";
  };
} | {
  ok: false;
  error: string;
} {
  const reason = String(opts.reason ?? "").trim();
  if (!reason) {
    return { ok: false, error: "reason is required" };
  }
  const kindRaw = String(opts.blockerKind ?? "other").trim().toLowerCase();
  const blockerKind = (
    SECURE_BLOCKER_KINDS.has(kindRaw) ? kindRaw : "other"
  ) as SecureBlockerKind;

  let surface: "browser" | "computer" | undefined;
  const surfaceRaw = String(opts.surface ?? "").trim().toLowerCase();
  if (surfaceRaw === "browser" || surfaceRaw === "computer") {
    surface = surfaceRaw;
  }
  const sessionId = String(opts.sessionId ?? "").trim() || undefined;
  if (sessionId && !surface) {
    return {
      ok: false,
      error: "surface (browser|computer) is required when sessionId is set",
    };
  }

  const fields: SecureCaptureField[] = [];
  if (Array.isArray(opts.fields)) {
    for (const item of opts.fields) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const id = String(row.id ?? "").trim();
      const label = String(row.label ?? "").trim();
      const destination = String(row.destination ?? "").trim();
      const inputRaw = String(row.inputType ?? "password").trim().toLowerCase();
      const inputType = (
        SECURE_INPUT_TYPES.has(inputRaw) ? inputRaw : "password"
      ) as SecureCaptureField["inputType"];
      if (!id || !label || !destination) continue;
      if (!isValidSecureDestination(destination)) {
        return {
          ok: false,
          error: `Invalid field destination "${destination}". Use connect:<provider>, admin:<key>, or vault:<ownerKind>:<name>.`,
        };
      }
      const placeholder =
        typeof row.placeholder === "string" && row.placeholder.trim()
          ? row.placeholder.trim().slice(0, 80)
          : undefined;
      fields.push({ id, label, inputType, destination, placeholder });
    }
  }

  const choices: Array<{ id: string; label: string }> = [];
  if (Array.isArray(opts.choices)) {
    for (const item of opts.choices) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const id = String(row.id ?? "").trim();
      const label = String(row.label ?? "").trim();
      if (!id || !label) continue;
      choices.push({ id, label });
    }
  }
  if (choices.length === 0) {
    if (blockerKind === "api_key_paste" && fields.length > 0) {
      choices.push({ id: "secure_saved", label: "Key saved. Continue" });
    } else if (
      blockerKind === "captcha" ||
      blockerKind === "email_verify" ||
      blockerKind === "otp" ||
      blockerKind === "login"
    ) {
      choices.push({ id: "human_finished", label: "I finished this step" });
      choices.push({ id: "need_help", label: "I need help" });
    } else {
      choices.push({ id: "human_finished", label: "Continue" });
    }
  }

  const sessionPause =
    sessionId && surface
      ? {
          surface,
          sessionId,
          mode: (blockerKind === "captcha" ||
          blockerKind === "email_verify" ||
          blockerKind === "otp" ||
          blockerKind === "login"
            ? "human"
            : "paused") as "paused" | "human",
        }
      : undefined;

  return {
    ok: true,
    uiAction: {
      type: "user_secure_capture",
      reason,
      blockerKind,
      surface,
      sessionId,
      fields,
      choices,
    },
    message:
      "A secure capture card is on screen for the user. Wait for them. Do not ask them to paste secrets into chat. Do not invent verify codes.",
    sessionPause,
  };
}

export function resolveGuideSurface(surface: string): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
} | {
  ok: false;
  error: string;
  available: string[];
} {
  const hit = matchByIdOrAlias(GUIDE_SURFACES, surface);
  if (!hit) {
    return {
      ok: false,
      error: `Unknown guide surface "${surface}".`,
      available: GUIDE_SURFACES.map((s) => s.id),
    };
  }
  return {
    ok: true,
    uiAction: hit.action,
    message: `Opening ${hit.label} for the user.`,
  };
}

export function resolveGuideGraphNode(node: string): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
} | {
  ok: false;
  error: string;
  available: string[];
} {
  const raw = node.trim();
  if (raw.startsWith("hub:")) {
    return {
      ok: true,
      uiAction: {
        type: "focus_node",
        nodeId: raw,
        label: raw,
      },
      message: `Focusing Graph node ${raw}.`,
    };
  }
  const hit = matchByIdOrAlias(GUIDE_GRAPH_NODES, raw);
  if (!hit) {
    return {
      ok: false,
      error: `Unknown Graph node "${node}".`,
      available: GUIDE_GRAPH_NODES.map((n) => n.id),
    };
  }
  return {
    ok: true,
    uiAction: {
      type: "focus_node",
      nodeId: hit.nodeId,
      label: hit.label,
    },
    message: `Focusing ${hit.label} on the Graph.`,
  };
}

/**
 * Validate a mini-tour. Unknown nodes are dropped. The client shows one stop
 * at a time for GRAPH_TOUR_DWELL_MS, then moves to the next.
 */
export function resolveGraphTour(rawStops: unknown): {
  ok: true;
  uiAction: GuideUiAction;
  message: string;
} | {
  ok: false;
  error: string;
  available: string[];
} {
  const available = GUIDE_GRAPH_NODES.map((n) => n.id);
  if (!Array.isArray(rawStops)) {
    return { ok: false, error: "stops must be a list of { node, say }.", available };
  }
  const stops: GraphTourStop[] = [];
  for (const item of rawStops) {
    if (stops.length >= GRAPH_TOUR_MAX_STOPS) break;
    if (!item || typeof item !== "object") continue;
    const record = item as { node?: unknown; say?: unknown };
    const node = typeof record.node === "string" ? record.node.trim() : "";
    const say = typeof record.say === "string" ? record.say.trim().slice(0, 280) : "";
    if (!node || !say) continue;
    const resolved = resolveGuideGraphNode(node);
    if (!resolved.ok || resolved.uiAction.type !== "focus_node") continue;
    stops.push({
      nodeId: resolved.uiAction.nodeId,
      label: resolved.uiAction.label,
      say,
    });
  }
  if (stops.length < 2) {
    return {
      ok: false,
      error: "A tour needs at least two known Graph nodes, each with one sentence.",
      available,
    };
  }
  return {
    ok: true,
    uiAction: { type: "graph_tour", dwellMs: GRAPH_TOUR_DWELL_MS, stops },
    message: `Tour queued: ${stops.map((s) => s.label).join(", ")}. Each stop stays for 10 seconds and the chat shows that sentence then. Do not repeat those sentences. After this, one short close: sign up for GodMode Inference, or GodMode Cloud with Inference.`,
  };
}

export function guideSurfacesCatalogText(): string {
  return GUIDE_SURFACES.map(
    (s) => `- ${s.id}: ${s.description}`
  ).join("\n");
}

export function guideNodesCatalogText(): string {
  return GUIDE_GRAPH_NODES.map(
    (n) => `- ${n.id} → ${n.nodeId} (${n.label})`
  ).join("\n");
}

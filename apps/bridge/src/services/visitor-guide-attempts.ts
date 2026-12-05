/**
 * Visitor guide attempts: capture how well Intelligence infers a product
 * question and opens the matching public page without being told.
 *
 * Every temporary-visitor guide turn is stored in `ai_visitor_guide_attempts`.
 * Reflection (RSI) reads the misses to propose prompt / rule / skill changes.
 */
import { v4 as uuidv4 } from "uuid";
import type { AppDatabase } from "../db.js";

export type VisitorGuideIntent =
  | "marketplace"
  | "downloads"
  | "pricing"
  | "security"
  | "contact"
  | "features"
  | "overview";

export type VisitorGuideAttemptOutcome =
  | "guided"
  | "partial"
  | "missed"
  | "wrong_page"
  | "failed"
  | "no_intent";

type IntentRule = {
  intent: VisitorGuideIntent;
  resourceId: string;
  pattern: RegExp;
};

/**
 * Order matters: specific commercial intents win over the generic product
 * questions. These match natural phrasing, not page names.
 */
const INTENT_RULES: IntentRule[] = [
  {
    intent: "marketplace",
    resourceId: "site:marketplace",
    pattern:
      /\b(marketplace|sell(?:er|ing)?|earn(?:ing)?|payout|listing|commission|revenue|shop|storefront)\b/i,
  },
  {
    intent: "downloads",
    resourceId: "site:downloads",
    pattern:
      /\b(download|install(?:er|ing)?|desktop|windows|macos|mac\b|linux|offline|self[-\s]?host(?:ed|ing)?|binary|app)\b/i,
  },
  {
    intent: "pricing",
    resourceId: "site:pricing",
    pattern:
      /\b(price|pricing|cost|how much|plans?|subscription|billing|pay(?:ment|ing)?|refund|trial|credit)\b/i,
  },
  {
    intent: "security",
    resourceId: "site:security",
    pattern:
      /\b(security|secure|privacy|safe|safety|encrypt(?:ed|ion)?|gdpr|data (?:handl|stor|own)|compliance)\b/i,
  },
  {
    intent: "contact",
    resourceId: "site:contact",
    pattern:
      /\b(contact|support|reach (?:you|out)|talk to (?:you|someone)|email)\b/i,
  },
  {
    intent: "features",
    resourceId: "site:features",
    pattern:
      /\b(features?|capabilit(?:y|ies)|what (?:can|does) (?:it|godmode|this)|what is godmode|how does (?:it|godmode)|graph|vault|inference|agents?|workspaces?|automat(?:e|ion)|organize|create|build)\b/i,
  },
  {
    intent: "overview",
    resourceId: "site:overview",
    pattern: /\b(godmode|platform|product|overview|explain|tour|getting started)\b/i,
  },
];

/** Does the message name a page or a browsing verb explicitly? */
export function isExplicitPageRequest(message: string): boolean {
  return /\b(open|show|display|pull up|bring up|go to|navigate|take me to)\b[\s\S]{0,40}\b(page|site|website|pricing|marketplace|downloads?|features?|security|contact|overview)\b/i.test(
    message
  );
}

/** Infer which public page a natural product question should open. */
export function inferVisitorGuideIntent(
  message: string
): { intent: VisitorGuideIntent; resourceId: string } | null {
  const text = (message ?? "").trim();
  if (!text) return null;
  for (const rule of INTENT_RULES) {
    if (rule.pattern.test(text)) {
      return { intent: rule.intent, resourceId: rule.resourceId };
    }
  }
  return null;
}

/** Prompt hint that turns inferred intent into a concrete required tool call. */
export function visitorIntentHarnessHint(message: string): string {
  const inferred = inferVisitorGuideIntent(message);
  if (!inferred) return "";
  return [
    `<visitor_intent resource="${inferred.resourceId}">`,
    `This turn is about ${inferred.intent}. Call open_public_resource with resourceId "${inferred.resourceId}" before you write the answer, then call ask_guide_choice once at the end.`,
    "Do not use open_guide_surface or focus_graph_node instead of the public page.",
    "</visitor_intent>",
  ].join("\n");
}

export type VisitorGuideToolPart = {
  kind?: string;
  name?: string;
  status?: string;
  result?: unknown;
  text?: string;
};

function resultJson(result: unknown): string {
  try {
    return JSON.stringify(result ?? null);
  } catch {
    return "";
  }
}

function resourceFromToolResult(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const record = result as Record<string, unknown>;
  const action = record.uiAction;
  if (action && typeof action === "object") {
    const type = (action as { type?: unknown }).type;
    const resourceId = (action as { resourceId?: unknown }).resourceId;
    if (type === "open_public_resource" && typeof resourceId === "string") {
      return resourceId;
    }
  }
  if (record.type === "open_public_resource" && typeof record.resourceId === "string") {
    return record.resourceId;
  }
  return null;
}

function resourceFromArgs(part: VisitorGuideToolPart): string | null {
  const args = (part as { args?: unknown }).args;
  if (!args || typeof args !== "object") return null;
  const value = (args as { resourceId?: unknown }).resourceId;
  return typeof value === "string" ? value : null;
}

export interface VisitorGuideAttemptInput {
  chatId: string;
  message: string;
  model?: string | null;
  provider?: string | null;
  parts?: VisitorGuideToolPart[];
  assistantText?: string;
  latencyMs?: number;
  error?: string | null;
}

export interface VisitorGuideAttemptRecord {
  id: string;
  chat_id: string;
  message: string;
  intent: string | null;
  resource: string | null;
  opened_resource: string | null;
  tools_json: string;
  asked_choice: number;
  explicit_request: number;
  outcome: VisitorGuideAttemptOutcome;
  model: string | null;
  provider: string | null;
  latency_ms: number;
  error: string | null;
  created_at: string;
}

function expectedResource(intent: string | null): string | null {
  if (!intent) return null;
  return (
    INTENT_RULES.find((rule) => rule.intent === intent)?.resourceId ?? null
  );
}

/** Derive the outcome from the turn's tool calls. Pure; unit-tested. */
export function classifyVisitorGuideAttempt(input: {
  message: string;
  parts?: VisitorGuideToolPart[];
  error?: string | null;
}): {
  intent: VisitorGuideIntent | null;
  resource: string | null;
  openedResource: string | null;
  tools: string[];
  askedChoice: boolean;
  explicitRequest: boolean;
  outcome: VisitorGuideAttemptOutcome;
} {
  const parts = input.parts ?? [];
  const tools: string[] = [];
  let openedResource: string | null = null;
  let askedChoice = false;

  for (const part of parts) {
    if (part.kind !== "tool") continue;
    const name = String(part.name ?? "").trim();
    if (name) tools.push(name);
    if (name === "ask_guide_choice") askedChoice = true;
    if (name === "open_public_resource") {
      const fromResult = resourceFromToolResult(part.result);
      const fromArgs = resourceFromArgs(part);
      const resourceId = fromResult ?? fromArgs;
      if (resourceId) openedResource = resourceId;
      // A running/failed call still counts as an attempt for telemetry.
      if (!resourceId) openedResource = openedResource ?? "";
    }
  }

  const inferred = inferVisitorGuideIntent(input.message);
  const expected = inferred?.resourceId ?? null;
  const explicitRequest = isExplicitPageRequest(input.message);
  const error = String(input.error ?? "").trim();

  let outcome: VisitorGuideAttemptOutcome;
  if (error) {
    outcome = "failed";
  } else if (!inferred) {
    outcome = "no_intent";
  } else if (!openedResource) {
    outcome = "missed";
  } else if (!matchesExpected(openedResource, expected)) {
    outcome = "wrong_page";
  } else if (!askedChoice) {
    outcome = "partial";
  } else {
    outcome = "guided";
  }

  return {
    intent: inferred?.intent ?? null,
    resource: expected,
    openedResource: openedResource || null,
    tools,
    askedChoice,
    explicitRequest,
    outcome,
  };
}

function matchesExpected(opened: string, expected: string | null): boolean {
  if (!expected) return false;
  if (opened === expected) return true;
  // Feature detail pages (site:features:*) satisfy the Features intent.
  if (expected === "site:features" && opened.startsWith("site:features")) {
    return true;
  }
  return false;
}

/** Persist one visitor guide attempt. Never throws into the chat turn. */
export function recordVisitorGuideAttempt(
  db: AppDatabase,
  input: VisitorGuideAttemptInput
): VisitorGuideAttemptRecord | null {
  try {
    const classified = classifyVisitorGuideAttempt(input);
    const record: VisitorGuideAttemptRecord = {
      id: uuidv4(),
      chat_id: input.chatId,
      message: input.message.slice(0, 2000),
      intent: classified.intent,
      resource: classified.resource,
      opened_resource: classified.openedResource,
      tools_json: JSON.stringify(classified.tools),
      asked_choice: classified.askedChoice ? 1 : 0,
      explicit_request: classified.explicitRequest ? 1 : 0,
      outcome: classified.outcome,
      model: input.model?.trim() ? input.model.trim() : null,
      provider: input.provider?.trim() ? input.provider.trim() : null,
      latency_ms: Math.max(0, Math.round(input.latencyMs ?? 0)),
      error: input.error?.trim() ? input.error.trim().slice(0, 1000) : null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO ai_visitor_guide_attempts
        (id, chat_id, message, intent, resource, opened_resource, tools_json,
         asked_choice, explicit_request, outcome, model, provider, latency_ms,
         error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.chat_id,
      record.message,
      record.intent,
      record.resource,
      record.opened_resource,
      record.tools_json,
      record.asked_choice,
      record.explicit_request,
      record.outcome,
      record.model,
      record.provider,
      record.latency_ms,
      record.error,
      record.created_at
    );
    return record;
  } catch (err) {
    console.warn(
      "[visitor-guide] attempt capture failed:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export function listVisitorGuideAttempts(
  db: AppDatabase,
  opts?: { limit?: number; outcome?: VisitorGuideAttemptOutcome | "miss" }
): VisitorGuideAttemptRecord[] {
  const limit = Math.max(1, Math.min(opts?.limit ?? 50, 500));
  try {
    if (opts?.outcome === "miss") {
      return db
        .prepare(
          `SELECT * FROM ai_visitor_guide_attempts
           WHERE outcome IN ('missed','wrong_page','partial','failed')
           ORDER BY created_at DESC LIMIT ?`
        )
        .all(limit) as VisitorGuideAttemptRecord[];
    }
    if (opts?.outcome) {
      return db
        .prepare(
          `SELECT * FROM ai_visitor_guide_attempts
           WHERE outcome = ? ORDER BY created_at DESC LIMIT ?`
        )
        .all(opts.outcome, limit) as VisitorGuideAttemptRecord[];
    }
    return db
      .prepare(
        `SELECT * FROM ai_visitor_guide_attempts
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(limit) as VisitorGuideAttemptRecord[];
  } catch {
    return [];
  }
}

/**
 * Compact miss list for a Reflection (RSI) brief. Returns an empty string when
 * the table is missing or there is nothing to learn from yet.
 */
export function visitorGuideMissBrief(
  db: AppDatabase,
  limit = 20
): string {
  const rows = listVisitorGuideAttempts(db, { outcome: "miss", limit });
  if (rows.length === 0) return "";
  const lines = rows.map((row) => {
    const tools = row.tools_json === "[]" ? "none" : row.tools_json;
    return [
      `- [${row.outcome}] "${row.message.slice(0, 160)}"`,
      `expected ${row.resource ?? row.intent ?? "product page"}`,
      `opened ${row.opened_resource ?? "nothing"}`,
      `tools ${tools}`,
      row.explicit_request ? "explicit page request" : "inferred from question",
      row.error ? `error ${row.error.slice(0, 120)}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
  });
  return [
    "Recent visitor guide misses (Intelligence should infer the product intent, open the matching public page, and end with ask_guide_choice):",
    ...lines,
    "Use these to propose a durable rule or skill. Do not invent pages or prices.",
  ].join("\n");
}

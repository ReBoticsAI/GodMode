/**
 * GodMode Inference grants: free trial, $1 packs, and subscription allowances.
 * Admin platform supply may only be spent when an active grant has budget left
 * and the caller is Intelligence managed chat.
 */

import { randomUUID } from "node:crypto";
import type { CoreDatabase } from "../core-db.js";
import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../core-db.js";
import { ensureTrialInferenceTables } from "./trial-inference-schema.js";
import {
  isGodModeInferenceSupplySecretId,
  LOCAL_LLM_SECRET_ID,
  resolveGodModeInferenceSupplyBySecretId,
} from "./godmode-inference-supply.js";
import { getUserDb } from "../user-registry.js";
import { removePlatformVaultSecret } from "./agents/agents-db.js";
import {
  OPENROUTER_API_KEY_SECRET_ID,
  OPENROUTER_API_KEY_SECRET_NAME,
} from "./openrouter-platform.js";

/** Keep in sync with trial-inference TRIAL_DEFAULT_BUDGET_USD. */
const TRIAL_DEFAULT_BUDGET_USD = 0.1;

export type GodModeInferenceGrantKind = "trial" | "pack" | "subscription";

export type GodModeInferenceGrantRow = {
  id: string;
  subject_key: string;
  user_id: string | null;
  visitor_key: string | null;
  provider: string;
  mechanism: string;
  status: string;
  kind: GodModeInferenceGrantKind;
  model_id: string;
  prompt_count: number;
  spent_usd: number;
  budget_usd: number | null;
  expires_at: string | null;
  stripe_session_id: string | null;
  stripe_subscription_id: string | null;
  /** OpenRouter Management key id when minted; never a secret. */
  provider_key_id: string | null;
  /** Full OpenRouter key hash for Management DELETE; do not send to clients. */
  provider_key_hash: string | null;
};

/** Default USD added when pack budget metadata is missing (legacy $1 → $5 floor). */
export const DEFAULT_PACK_BUDGET_USD = 5;

/** Heuristic USD per managed turn when providers do not return cost. */
export const DEFAULT_TURN_COST_USD = 0.002;

/**
 * GodMode Inference retail (2× Z.AI GLM-5.3 Flash list).
 * Override with GODMODE_INFERENCE_RETAIL_*_PER_M_USD.
 */
export const DEFAULT_RETAIL_INPUT_PER_M_USD = 0.3;
export const DEFAULT_RETAIL_CACHED_PER_M_USD = 0.06;
export const DEFAULT_RETAIL_OUTPUT_PER_M_USD = 1;

export type GodModeInferenceUsage = {
  promptTokens: number;
  cachedTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
};

function readEnv(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v || undefined;
}

function retailRatePerM(envName: string, fallback: number): number {
  const raw = Number(readEnv(envName));
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

export function godModeInferenceRetailRates(): {
  inputPerM: number;
  cachedPerM: number;
  outputPerM: number;
} {
  return {
    inputPerM: retailRatePerM(
      "GODMODE_INFERENCE_RETAIL_INPUT_PER_M_USD",
      DEFAULT_RETAIL_INPUT_PER_M_USD
    ),
    cachedPerM: retailRatePerM(
      "GODMODE_INFERENCE_RETAIL_CACHED_PER_M_USD",
      DEFAULT_RETAIL_CACHED_PER_M_USD
    ),
    outputPerM: retailRatePerM(
      "GODMODE_INFERENCE_RETAIL_OUTPUT_PER_M_USD",
      DEFAULT_RETAIL_OUTPUT_PER_M_USD
    ),
  };
}

/** Retail USD for a turn. Prompt tokens include cached; cached is billed at the lower rate. */
export function godModeInferenceRetailUsd(usage: GodModeInferenceUsage): number {
  const rates = godModeInferenceRetailRates();
  const prompt = Math.max(0, Number(usage.promptTokens) || 0);
  const cached = Math.min(prompt, Math.max(0, Number(usage.cachedTokens) || 0));
  const input = Math.max(0, prompt - cached);
  const output =
    Math.max(0, Number(usage.completionTokens) || 0) +
    Math.max(0, Number(usage.reasoningTokens) || 0);
  const usd =
    (input * rates.inputPerM +
      cached * rates.cachedPerM +
      output * rates.outputPerM) /
    1_000_000;
  return Number.isFinite(usd) ? Math.max(0, usd) : 0;
}

/**
 * Map OpenAI-compatible usage (incl. Z.AI details) into retail usage.
 * Returns null when the payload has no usable token counts.
 */
export function parseGodModeInferenceUsage(
  raw: unknown
): GodModeInferenceUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  const prompt = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
  const completion = Number(u.completion_tokens ?? u.output_tokens ?? 0);
  const details =
    u.prompt_tokens_details && typeof u.prompt_tokens_details === "object"
      ? (u.prompt_tokens_details as Record<string, unknown>)
      : null;
  const outDetails =
    u.completion_tokens_details && typeof u.completion_tokens_details === "object"
      ? (u.completion_tokens_details as Record<string, unknown>)
      : null;
  const cached = Number(
    u.cached_tokens ?? details?.cached_tokens ?? details?.cached_tokens_total ?? 0
  );
  const reasoning = Number(
    u.reasoning_tokens ?? outDetails?.reasoning_tokens ?? 0
  );
  if (
    !Number.isFinite(prompt) &&
    !Number.isFinite(completion) &&
    !Number.isFinite(reasoning)
  ) {
    return null;
  }
  const promptTokens = Number.isFinite(prompt) ? Math.max(0, prompt) : 0;
  const completionTokens = Number.isFinite(completion)
    ? Math.max(0, completion)
    : 0;
  const reasoningTokens = Number.isFinite(reasoning) ? Math.max(0, reasoning) : 0;
  const cachedTokens = Number.isFinite(cached) ? Math.max(0, cached) : 0;
  if (promptTokens + completionTokens + reasoningTokens <= 0) return null;
  return {
    promptTokens,
    cachedTokens,
    completionTokens,
    reasoningTokens,
  };
}

export function packBudgetUsd(): number {
  const raw = Number(readEnv("GODMODE_INFERENCE_PACK_BUDGET_USD"));
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PACK_BUDGET_USD;
}

export function turnCostUsd(): number {
  const raw = Number(readEnv("GODMODE_INFERENCE_TURN_COST_USD"));
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TURN_COST_USD;
}

function ensureSchema(db: CoreDatabase = getCloudDb()): void {
  ensureTrialInferenceTables(db);
}

function mapRow(row: Record<string, unknown>): GodModeInferenceGrantRow {
  const kindRaw = String(row.kind ?? "trial");
  const kind: GodModeInferenceGrantKind =
    kindRaw === "pack" || kindRaw === "subscription" ? kindRaw : "trial";
  return {
    id: String(row.id),
    subject_key: String(row.subject_key),
    user_id: (row.user_id as string | null) ?? null,
    visitor_key: (row.visitor_key as string | null) ?? null,
    provider: String(row.provider ?? ""),
    mechanism: String(row.mechanism ?? ""),
    status: String(row.status ?? ""),
    kind,
    model_id: String(row.model_id ?? ""),
    prompt_count: Number(row.prompt_count ?? 0),
    spent_usd: Number(row.spent_usd ?? 0),
    budget_usd:
      row.budget_usd == null || row.budget_usd === ""
        ? null
        : Number(row.budget_usd),
    expires_at: (row.expires_at as string | null) ?? null,
    stripe_session_id: (row.stripe_session_id as string | null) ?? null,
    stripe_subscription_id:
      (row.stripe_subscription_id as string | null) ?? null,
    provider_key_id: (row.provider_key_id as string | null) ?? null,
    provider_key_hash: (row.provider_key_hash as string | null) ?? null,
  };
}

/** Truncate OpenRouter key hash for Admin UI (never full hash). */
export function maskProviderKeyHash(hash: string | null | undefined): string | null {
  const h = (hash ?? "").trim();
  if (!h) return null;
  if (h.length <= 12) return `${h.slice(0, 4)}…`;
  return `${h.slice(0, 8)}…`;
}

export function remainingBudgetUsd(grant: GodModeInferenceGrantRow): number {
  if (grant.budget_usd == null) return Infinity;
  return Math.max(0, grant.budget_usd - grant.spent_usd);
}

export function isGrantSpendable(grant: GodModeInferenceGrantRow | null): boolean {
  if (!grant || grant.status !== "active") return false;
  if (grant.expires_at) {
    const exp = Date.parse(grant.expires_at);
    if (Number.isFinite(exp) && exp < Date.now()) return false;
  }
  return remainingBudgetUsd(grant) > 0;
}

/**
 * Find the best active grant for a user (or visitor subject).
 * Prefer paid kinds with remaining budget, then trial.
 */
export function findActiveGodModeInferenceGrant(opts: {
  userId?: string | null;
  visitorKey?: string | null;
  subjectKey?: string | null;
  db?: CoreDatabase;
}): GodModeInferenceGrantRow | null {
  const db = opts.db ?? getCloudDb();
  ensureSchema(db);

  const candidates: GodModeInferenceGrantRow[] = [];
  if (opts.userId) {
    const rows = db
      .prepare(
        `SELECT * FROM trial_inference_grants
         WHERE user_id=? AND status='active'
         ORDER BY updated_at DESC`
      )
      .all(opts.userId) as Array<Record<string, unknown>>;
    candidates.push(...rows.map(mapRow));
  }
  if (opts.subjectKey) {
    const row = db
      .prepare(
        `SELECT * FROM trial_inference_grants WHERE subject_key=? AND status='active'`
      )
      .get(opts.subjectKey) as Record<string, unknown> | undefined;
    if (row) candidates.push(mapRow(row));
  }
  if (opts.visitorKey) {
    const rows = db
      .prepare(
        `SELECT * FROM trial_inference_grants
         WHERE visitor_key=? AND status='active'
         ORDER BY updated_at DESC`
      )
      .all(opts.visitorKey) as Array<Record<string, unknown>>;
    candidates.push(...rows.map(mapRow));
  }

  const spendable = candidates.filter(isGrantSpendable);
  if (!spendable.length) return null;
  spendable.sort((a, b) => {
    const rank = (k: GodModeInferenceGrantKind) =>
      k === "subscription" ? 0 : k === "pack" ? 1 : 2;
    return rank(a.kind) - rank(b.kind);
  });
  return spendable[0] ?? null;
}

export function recordGodModeInferenceSpend(opts: {
  grantId: string;
  usd?: number;
  db?: CoreDatabase;
}): GodModeInferenceGrantRow | null {
  const db = opts.db ?? getCloudDb();
  ensureSchema(db);
  const cost = opts.usd ?? turnCostUsd();
  db.prepare(
    `UPDATE trial_inference_grants
     SET spent_usd = spent_usd + ?,
         prompt_count = prompt_count + 1,
         updated_at = datetime('now'),
         status = CASE
           WHEN budget_usd IS NOT NULL AND (spent_usd + ?) >= budget_usd
             THEN 'expired'
           ELSE status
         END
     WHERE id=? AND status='active'`
  ).run(cost, cost, opts.grantId);
  const row = db
    .prepare(`SELECT * FROM trial_inference_grants WHERE id=?`)
    .get(opts.grantId) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function markGodModeInferenceGrantConverted(opts: {
  userId?: string | null;
  subjectKey?: string | null;
  db?: CoreDatabase;
}): void {
  const db = opts.db ?? getCloudDb();
  ensureSchema(db);
  if (opts.userId) {
    db.prepare(
      `UPDATE trial_inference_grants
       SET status='converted', updated_at=datetime('now')
       WHERE user_id=? AND status='active' AND mechanism='godmodeInferenceSupply'`
    ).run(opts.userId);
  }
  if (opts.subjectKey) {
    db.prepare(
      `UPDATE trial_inference_grants
       SET status='converted', updated_at=datetime('now')
       WHERE subject_key=? AND status='active' AND mechanism='godmodeInferenceSupply'`
    ).run(opts.subjectKey);
  }
}

export function topUpGodModeInferenceGrant(opts: {
  userId: string;
  kind: "pack" | "subscription";
  budgetUsd: number;
  modelId?: string;
  stripeSessionId?: string | null;
  stripeSubscriptionId?: string | null;
  expiresAt?: string | null;
  db?: CoreDatabase;
}): GodModeInferenceGrantRow {
  const db = opts.db ?? getCloudDb();
  ensureSchema(db);
  const subjectKey = `user:${opts.userId}:godmode-inference`;
  const existing = db
    .prepare(
      `SELECT * FROM trial_inference_grants WHERE subject_key=?`
    )
    .get(subjectKey) as Record<string, unknown> | undefined;

  if (existing) {
    const prev = mapRow(existing);
    const remaining = remainingBudgetUsd(prev);
    const nextBudget =
      (Number.isFinite(remaining) ? remaining : 0) + opts.budgetUsd;
    db.prepare(
      `UPDATE trial_inference_grants
       SET status='active',
           kind=?,
           mechanism='godmodeInferenceSupply',
           spent_usd=0,
           budget_usd=?,
           expires_at=?,
           stripe_session_id=COALESCE(?, stripe_session_id),
           stripe_subscription_id=COALESCE(?, stripe_subscription_id),
           user_id=?,
           updated_at=datetime('now')
       WHERE id=?`
    ).run(
      opts.kind,
      nextBudget,
      opts.expiresAt ?? null,
      opts.stripeSessionId ?? null,
      opts.stripeSubscriptionId ?? null,
      opts.userId,
      prev.id
    );
    const row = db
      .prepare(`SELECT * FROM trial_inference_grants WHERE id=?`)
      .get(prev.id) as Record<string, unknown>;
    return mapRow(row);
  }

  const id = randomUUID();
  db.prepare(
    `INSERT INTO trial_inference_grants (
       id, subject_key, user_id, visitor_key, provider, mechanism, status,
       kind, model_id, prompt_count, spent_usd, budget_usd, expires_at,
       stripe_session_id, stripe_subscription_id
     ) VALUES (?, ?, ?, NULL, 'godmode', 'godmodeInferenceSupply', 'active',
       ?, ?, 0, 0, ?, ?, ?, ?)`
  ).run(
    id,
    subjectKey,
    opts.userId,
    opts.kind,
    opts.modelId ?? "godmode-inference",
    opts.budgetUsd,
    opts.expiresAt ?? null,
    opts.stripeSessionId ?? null,
    opts.stripeSubscriptionId ?? null
  );
  const row = db
    .prepare(`SELECT * FROM trial_inference_grants WHERE id=?`)
    .get(id) as Record<string, unknown>;
  return mapRow(row);
}

const CREDIT_APPLIED_META_PREFIX = "godmode_inference.credit_applied.";

/**
 * Top up once per Stripe event / checkout session id (signup + webhook safe).
 * Returns null when this idempotency key was already applied.
 */
export function topUpGodModeInferenceGrantOnce(opts: {
  userId: string;
  kind: "pack" | "subscription";
  budgetUsd: number;
  idempotencyKey: string;
  stripeSubscriptionId?: string | null;
  db?: CoreDatabase;
}): GodModeInferenceGrantRow | null {
  const key = opts.idempotencyKey.trim();
  if (!key) {
    return topUpGodModeInferenceGrant({
      userId: opts.userId,
      kind: opts.kind,
      budgetUsd: opts.budgetUsd,
      stripeSubscriptionId: opts.stripeSubscriptionId,
      db: opts.db,
    });
  }
  const db = opts.db ?? getCloudDb();
  ensureSchema(db);
  const metaKey = `${CREDIT_APPLIED_META_PREFIX}${key}`;
  try {
    if (getPlatformMeta(db, metaKey)) return null;
  } catch {
    /* Cloud DB optional in some tests */
  }
  const grant = topUpGodModeInferenceGrant({
    userId: opts.userId,
    kind: opts.kind,
    budgetUsd: opts.budgetUsd,
    stripeSessionId: key,
    stripeSubscriptionId: opts.stripeSubscriptionId,
    db,
  });
  try {
    setPlatformMeta(db, metaKey, opts.userId);
  } catch {
    /* ignore */
  }
  return grant;
}

export function listGodModeInferenceGrantStats(db: CoreDatabase = getCloudDb()): {
  activeGrants: number;
  totalSpentUsd: number;
  totalBudgetUsd: number;
} {
  ensureSchema(db);
  const active = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM trial_inference_grants WHERE status='active'`
      )
      .get() as { c: number }
  ).c;
  const sums = db
    .prepare(
      `SELECT COALESCE(SUM(spent_usd),0) AS s, COALESCE(SUM(budget_usd),0) AS b
       FROM trial_inference_grants`
    )
    .get() as { s: number; b: number };
  return {
    activeGrants: active,
    totalSpentUsd: Number(sums.s) || 0,
    totalBudgetUsd: Number(sums.b) || 0,
  };
}

const META_DEFAULT_TRIAL_BUDGET = "godmode_inference.default_trial_budget_usd";

/** Admin-configured default trial budget, else env, else $0.10. */
export function defaultTrialBudgetUsd(db: CoreDatabase = getCloudDb()): number {
  try {
    const rawMeta = getPlatformMeta(db, META_DEFAULT_TRIAL_BUDGET);
    if (rawMeta) {
      const n = Number(rawMeta);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch {
    /* Cloud DB unavailable in some unit tests */
  }
  const raw = Number(readEnv("TRIAL_INFERENCE_BUDGET_USD"));
  return Number.isFinite(raw) && raw > 0 ? raw : TRIAL_DEFAULT_BUDGET_USD;
}

export function setDefaultTrialBudgetUsd(
  usd: number,
  db: CoreDatabase = getCloudDb()
): number {
  const next = Math.max(0.01, Number(usd));
  if (!Number.isFinite(next)) {
    throw Object.assign(new Error("Invalid trial budget"), { status: 400 });
  }
  setPlatformMeta(db, META_DEFAULT_TRIAL_BUDGET, String(next));
  return next;
}

export type AdminGodModeInferenceGrant = Omit<
  GodModeInferenceGrantRow,
  "provider_key_hash"
> & {
  remaining_usd: number | null;
  updated_at: string | null;
  provider_key_hash_masked: string | null;
};

export function toAdminGodModeInferenceGrant(
  g: GodModeInferenceGrantRow,
  updatedAt?: string | null
): AdminGodModeInferenceGrant {
  const rem = remainingBudgetUsd(g);
  const { provider_key_hash, ...rest } = g;
  return {
    ...rest,
    remaining_usd: Number.isFinite(rem) ? rem : null,
    updated_at: updatedAt ?? null,
    provider_key_hash_masked: maskProviderKeyHash(provider_key_hash),
  };
}

export function listAdminGodModeInferenceGrants(opts?: {
  limit?: number;
  status?: string | null;
  db?: CoreDatabase;
}): AdminGodModeInferenceGrant[] {
  const db = opts?.db ?? getCloudDb();
  ensureSchema(db);
  const limit = Math.min(200, Math.max(1, Number(opts?.limit) || 50));
  const status = opts?.status?.trim() || null;
  const rows = (
    status
      ? (db
          .prepare(
            `SELECT * FROM trial_inference_grants
             WHERE status=?
             ORDER BY updated_at DESC
             LIMIT ?`
          )
          .all(status, limit) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT * FROM trial_inference_grants
             ORDER BY updated_at DESC
             LIMIT ?`
          )
          .all(limit) as Array<Record<string, unknown>>)
  );
  return rows.map((row) =>
    toAdminGodModeInferenceGrant(
      mapRow(row),
      (row.updated_at as string | null) ?? null
    )
  );
}

export function getGodModeInferenceGrantById(
  id: string,
  db: CoreDatabase = getCloudDb()
): GodModeInferenceGrantRow | null {
  ensureSchema(db);
  const row = db
    .prepare(`SELECT * FROM trial_inference_grants WHERE id=?`)
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function revokeGodModeInferenceGrant(
  id: string,
  db: CoreDatabase = getCloudDb()
): GodModeInferenceGrantRow | null {
  ensureSchema(db);
  const existing = getGodModeInferenceGrantById(id, db);
  if (!existing) return null;
  db.prepare(
    `UPDATE trial_inference_grants
     SET status='revoked', updated_at=datetime('now')
     WHERE id=?`
  ).run(id);
  return getGodModeInferenceGrantById(id, db);
}

async function deleteOpenRouterManagedKey(opts: {
  hash: string;
  mgmtKey: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; detail?: string }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(
      `https://openrouter.ai/api/v1/keys/${encodeURIComponent(opts.hash)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${opts.mgmtKey}` },
      }
    );
    if (res.ok || res.status === 404) return { ok: true };
    return {
      ok: false,
      detail: `OpenRouter DELETE failed (${res.status})`,
    };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

function clearMintedOpenRouterVault(userId: string): void {
  try {
    removePlatformVaultSecret(getUserDb(userId), {
      baseId: OPENROUTER_API_KEY_SECRET_ID,
      name: OPENROUTER_API_KEY_SECRET_NAME,
      userId,
    });
  } catch (err) {
    console.warn(
      "[godmode-inference] vault clear soft-fail:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

/**
 * Admin revoke: DB hard-stop, plus OpenRouter DELETE + Vault clear for mgmtApi mints.
 */
export async function revokeAdminGodModeInferenceGrant(
  id: string,
  opts?: {
    db?: CoreDatabase;
    fetchImpl?: typeof fetch;
    mgmtKey?: string | null;
  }
): Promise<AdminGodModeInferenceGrant | null> {
  const db = opts?.db ?? getCloudDb();
  ensureSchema(db);
  const existing = getGodModeInferenceGrantById(id, db);
  if (!existing) return null;

  if (
    existing.mechanism === "mgmtApi" &&
    existing.provider_key_hash
  ) {
    const mgmtKey =
      opts?.mgmtKey ??
      process.env.OPENROUTER_MANAGEMENT_API_KEY?.trim() ??
      "";
    if (mgmtKey) {
      const deleted = await deleteOpenRouterManagedKey({
        hash: existing.provider_key_hash,
        mgmtKey,
        fetchImpl: opts?.fetchImpl,
      });
      if (!deleted.ok) {
        console.warn(
          "[godmode-inference] OpenRouter key delete soft-fail:",
          deleted.detail
        );
      }
    } else {
      console.warn(
        "[godmode-inference] mgmtApi revoke without OPENROUTER_MANAGEMENT_API_KEY; DB revoke only"
      );
    }
  }

  if (existing.mechanism === "mgmtApi" && existing.user_id) {
    clearMintedOpenRouterVault(existing.user_id);
  }

  const revoked = revokeGodModeInferenceGrant(id, db);
  if (!revoked) return null;
  const row = db
    .prepare(`SELECT updated_at FROM trial_inference_grants WHERE id=?`)
    .get(id) as { updated_at?: string } | undefined;
  return toAdminGodModeInferenceGrant(revoked, row?.updated_at ?? null);
}

export function patchGodModeInferenceGrantBudget(
  id: string,
  budgetUsd: number,
  db: CoreDatabase = getCloudDb()
): GodModeInferenceGrantRow | null {
  ensureSchema(db);
  const existing = getGodModeInferenceGrantById(id, db);
  if (!existing) return null;
  const next = Math.max(0, Number(budgetUsd));
  if (!Number.isFinite(next)) {
    throw Object.assign(new Error("Invalid budget"), { status: 400 });
  }
  const status =
    existing.status === "revoked" || existing.status === "converted"
      ? existing.status
      : next > existing.spent_usd
        ? "active"
        : "expired";
  db.prepare(
    `UPDATE trial_inference_grants
     SET budget_usd=?, status=?, updated_at=datetime('now')
     WHERE id=?`
  ).run(next, status, id);
  return getGodModeInferenceGrantById(id, db);
}

export type ManagedSupplyResolveCtx = {
  agentId: string;
  userId?: string | null;
  visitorKey?: string | null;
  subjectKey?: string | null;
  /** When true, skip grant check (Admin attach / ensureTrial only). */
  provisionAttach?: boolean;
  /**
   * Platform Admin: GodMode Inference supply is unlimited (no grant burn).
   * Still requires a configured Admin / env supply key.
   */
  isAdmin?: boolean;
  db?: CoreDatabase;
};

/**
 * Resolve Admin / env GodMode Inference supply for managed chat (Intelligence
 * or any agent using GodMode Inference Auto / supply secret ids).
 * Returns null when no spendable grant exists (unless provisionAttach or Admin).
 */
export function resolveGodModeInferenceSupplyForManagedChat(
  secretId: string,
  ctx: ManagedSupplyResolveCtx
): string | null {
  if (!isGodModeInferenceSupplySecretId(secretId)) return null;

  const base = secretId.includes("__agent__")
    ? secretId.split("__agent__")[0]!
    : secretId;
  // Attached local llama (LLAMA_EXTERNAL) is free compute; do not require a
  // spendable GodMode Inference grant.
  if (base === LOCAL_LLM_SECRET_ID) {
    return resolveGodModeInferenceSupplyBySecretId(secretId);
  }

  // Platform Admin dogfood / ops: unlimited platform supply (keys still required).
  if (!ctx.provisionAttach && !ctx.isAdmin) {
    const grant = findActiveGodModeInferenceGrant({
      userId: ctx.userId,
      visitorKey: ctx.visitorKey,
      subjectKey: ctx.subjectKey,
      db: ctx.db,
    });
    if (!isGrantSpendable(grant)) return null;
  }

  return resolveGodModeInferenceSupplyBySecretId(secretId);
}

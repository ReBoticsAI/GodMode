/**
 * Per-user Inference Auto supply (Platform Vault keys only).
 *
 * Never pooled with Admin / env GodMode Inference platform supply.
 * Platform keys exist only to onboard new users onto their own Auto pool.
 */

import type { AppDatabase } from "../db.js";
import { getUserDb } from "../user-registry.js";
import {
  getSecretValue,
  platformVaultSecretId,
  resolvePlatformVaultSecret,
} from "./agents/agents-db.js";
import {
  listFreeSlotProviders,
  listPaidSlotProviders,
} from "./free-inference-providers/index.js";
import {
  isLocalAutoSupplyReady,
  type GodModeInferenceProvider,
} from "./godmode-inference-supply.js";

/** User Inference · Auto catalog / agent selection (distinct from GodMode Auto). */
export const USER_AUTO_SECRET_ID = "user-auto";
export const USER_AUTO_MODEL_ID = "user/auto";
export const USER_AUTO_TRANSPORT = "user_auto";

export type UserInferenceSlot = {
  provider: string;
  baseId: string;
  name: string;
  label: string;
};

function slotsFromRegistry(
  defs: ReturnType<typeof listFreeSlotProviders>
): UserInferenceSlot[] {
  const out: UserInferenceSlot[] = [];
  for (const def of defs) {
    if (def.auth !== "api_key") continue;
    // Auto pool uses Wave A first; Wave B remains connectable for seed UI.
    out.push({
      provider: def.id,
      baseId: def.vaultBaseId,
      name: def.vaultSecretName,
      label: def.label,
    });
  }
  return out;
}

/** Free-tier friendly keys featured under Vault "Free Inference". */
export const FREE_INFERENCE_SLOTS: UserInferenceSlot[] = slotsFromRegistry(
  listFreeSlotProviders()
);

/** Paid / Supported BYOK that also feeds User Inference · Auto. */
export const PAID_INFERENCE_SLOTS: UserInferenceSlot[] = slotsFromRegistry(
  listPaidSlotProviders()
);

/** All Vault slots that feed User Inference · Auto. */
export const USER_AUTO_SUPPLY_SLOTS = [
  ...FREE_INFERENCE_SLOTS,
  ...PAID_INFERENCE_SLOTS,
];

export function isUserAutoSecretId(id: string): boolean {
  const base = id.includes("__agent__") ? id.split("__agent__")[0]! : id;
  return base === USER_AUTO_SECRET_ID;
}

export function isUserAutoModelId(model: string | null | undefined): boolean {
  const m = (model ?? "").trim().toLowerCase();
  return m === USER_AUTO_MODEL_ID || m === "user-auto" || m === "user_auto";
}

export function isUserAutoTransport(
  transport: string | null | undefined
): boolean {
  return (transport ?? "").trim() === USER_AUTO_TRANSPORT;
}

function readUserVaultPlain(
  userId: string,
  baseId: string,
  name: string
): string | null {
  try {
    const userDb = getUserDb(userId);
    const byId = getSecretValue(userDb, platformVaultSecretId(baseId, null));
    if (byId?.trim()) return byId.trim();
    return (
      resolvePlatformVaultSecret(userDb, {
        baseId,
        name,
        userId,
      })?.trim() || null
    );
  } catch {
    return null;
  }
}

export function userHasVaultKeyForProvider(
  userId: string | null | undefined,
  provider: GodModeInferenceProvider | string
): boolean {
  if (!userId?.trim() || provider === "local") return false;
  const slot = USER_AUTO_SUPPLY_SLOTS.find((s) => s.provider === provider);
  if (!slot) return false;
  return Boolean(readUserVaultPlain(userId, slot.baseId, slot.name));
}

/** User Vault key only (never Admin / env platform supply). */
export function resolveUserVaultSupplyKey(
  provider: GodModeInferenceProvider | string,
  userId?: string | null
): string | null {
  if (!userId?.trim() || provider === "local") {
    if (provider === "local" && isLocalAutoSupplyReady()) return "local";
    return null;
  }
  const slot = USER_AUTO_SUPPLY_SLOTS.find((s) => s.provider === provider);
  if (!slot) return null;
  return readUserVaultPlain(userId, slot.baseId, slot.name);
}
/**
 * True when the user has at least one own Vault Free/Paid Inference key.
 * Does not count shared LLAMA_EXTERNAL local attach (that is not "User
 * Inference filled" for handoff).
 */
export function userHasOwnVaultInferenceSupply(
  userId: string | null | undefined
): boolean {
  if (!userId?.trim()) return false;
  return USER_AUTO_SUPPLY_SLOTS.some((s) =>
    userHasVaultKeyForProvider(userId, s.provider)
  );
}

/** User can leave first-key guide when they have Vault keys or local Auto. */
export function userHasInferenceSupply(
  userId: string | null | undefined
): boolean {
  if (isLocalAutoSupplyReady()) return true;
  return userHasOwnVaultInferenceSupply(userId);
}

/** Catalog gate for User Inference · Auto. */
export function isUserInferenceAutoReady(
  userId?: string | null
): boolean {
  return userHasInferenceSupply(userId);
}

/**
 * Handoff: GodMode Inference · Auto is for onboarding until the user has
 * their own Vault Inference keys. Admins stay exempt. Local attach alone
 * does not disable GodMode Auto.
 */
export function shouldOfferGodModeInferenceAuto(opts: {
  userId?: string | null;
  isAdmin?: boolean;
}): boolean {
  if (opts.isAdmin) return true;
  if (userHasOwnVaultInferenceSupply(opts.userId)) return false;
  return true;
}

export function listUserAutoSupplyStatus(
  userId: string | null | undefined,
  _workspaceDb?: AppDatabase
): Array<{
  provider: string;
  baseId: string;
  label: string;
  connected: boolean;
  tier: "free" | "paid";
}> {
  const mapSlot = (s: UserInferenceSlot, tier: "free" | "paid") => ({
    provider: s.provider,
    baseId: s.baseId,
    label: s.label,
    connected: userId?.trim()
      ? userHasVaultKeyForProvider(userId, s.provider)
      : false,
    tier,
  });
  return [
    ...FREE_INFERENCE_SLOTS.map((s) => mapSlot(s, "free")),
    ...PAID_INFERENCE_SLOTS.map((s) => mapSlot(s, "paid")),
  ];
}

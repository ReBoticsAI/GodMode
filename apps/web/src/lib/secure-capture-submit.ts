/**
 * Submit secure-capture field values to Vault / Connect / Admin APIs.
 * Values must never be written into chat message history.
 */

import {
  connectGoogleAiApiKey,
  connectGroqApiKey,
  connectOpenRouterApiKey,
  connectOpencodeConsoleApiKey,
  connectOpencodeGoApiKey,
  createAiSecret,
  updateGodModeInferenceConfig,
} from "@/api";

export type SecureSubmitResult = {
  ok: boolean;
  label: string;
  masked?: string;
  error?: string;
};

const ADMIN_TYPED_KEY_MAP: Record<
  string,
  keyof {
    openrouterApiKey: string;
    groqApiKey: string;
    googleAiApiKey: string;
    deepseekApiKey: string;
    zaiApiKey: string;
    zaiCodingApiKey: string;
    dashscopeApiKey: string;
  }
> = {
  openrouter: "openrouterApiKey",
  groq: "groqApiKey",
  google_ai: "googleAiApiKey",
  deepseek: "deepseekApiKey",
  zai: "zaiApiKey",
  zai_coding: "zaiCodingApiKey",
  dashscope: "dashscopeApiKey",
};

async function submitConnect(
  provider: string,
  value: string,
  agentId?: string | null
): Promise<SecureSubmitResult> {
  const key = value.trim();
  if (!key) return { ok: false, label: provider, error: "Value is empty" };
  switch (provider.toLowerCase()) {
    case "openrouter": {
      const res = await connectOpenRouterApiKey(key, agentId);
      return {
        ok: true,
        label: "OpenRouter",
        masked: res.status.masked,
      };
    }
    case "groq": {
      const res = await connectGroqApiKey(key, agentId);
      return {
        ok: true,
        label: "Groq",
        masked: res.status.masked,
      };
    }
    case "google_ai":
    case "google-ai":
    case "google": {
      const res = await connectGoogleAiApiKey(key, agentId);
      return {
        ok: true,
        label: "Google AI",
        masked: res.status.masked,
      };
    }
    case "opencode_console":
    case "opencode-console": {
      const res = await connectOpencodeConsoleApiKey(key, agentId);
      return {
        ok: true,
        label: "OpenCode Console",
        masked: res.status.masked,
      };
    }
    case "opencode_go":
    case "opencode-go": {
      const res = await connectOpencodeGoApiKey(key, agentId);
      return {
        ok: true,
        label: "OpenCode Go",
        masked: res.status.masked,
      };
    }
    default:
      return {
        ok: false,
        label: provider,
        error: `Unknown connect provider "${provider}"`,
      };
  }
}

async function submitAdmin(
  adminKey: string,
  value: string
): Promise<SecureSubmitResult> {
  const id = adminKey.toLowerCase();
  const key = value.trim();
  if (!key) return { ok: false, label: adminKey, error: "Value is empty" };
  const typedField = ADMIN_TYPED_KEY_MAP[id];
  if (typedField) {
    const cfg = await updateGodModeInferenceConfig({ [typedField]: key });
    const statusKey =
      typedField === "openrouterApiKey"
        ? cfg.openrouter
        : typedField === "groqApiKey"
          ? cfg.groq
          : typedField === "googleAiApiKey"
            ? cfg.googleAi
            : typedField === "deepseekApiKey"
              ? cfg.deepseek
              : typedField === "zaiApiKey"
                ? cfg.zai
                : typedField === "zaiCodingApiKey"
                  ? cfg.zaiCoding
                  : cfg.dashscope;
    return {
      ok: true,
      label: `Admin ${adminKey}`,
      masked: statusKey.masked ?? undefined,
    };
  }
  // Registry bag Admin supply (OpenCode Console, Cerebras, …).
  const cfg = await updateGodModeInferenceConfig({
    freeProviderKeys: { [id]: key },
  });
  const bagStatus = cfg.bag?.[id];
  return {
    ok: true,
    label: `Admin ${adminKey}`,
    masked: bagStatus?.masked ?? undefined,
  };
}

async function submitVault(
  ownerKind: string,
  name: string,
  value: string,
  agentId?: string | null
): Promise<SecureSubmitResult> {
  const key = value.trim();
  if (!key) return { ok: false, label: name, error: "Value is empty" };
  const kind = ownerKind.toLowerCase();
  if (kind !== "platform" && kind !== "user" && kind !== "agent") {
    return { ok: false, label: name, error: `Invalid vault owner "${ownerKind}"` };
  }
  if (kind === "agent") {
    if (!agentId) {
      return {
        ok: false,
        label: name,
        error: "Agent id required for agent vault destination",
      };
    }
    await createAiSecret(name, key, { ownerKind: "agent", agentId });
  } else {
    await createAiSecret(name, key, { ownerKind: kind });
  }
  return { ok: true, label: name };
}

/**
 * Parse destination and write the secret. Never returns the raw value.
 */
export async function submitSecureDestination(
  destination: string,
  value: string,
  opts?: { agentId?: string | null }
): Promise<SecureSubmitResult> {
  const dest = destination.trim();
  const agentId = opts?.agentId ?? null;
  try {
    if (dest.toLowerCase().startsWith("connect:")) {
      return await submitConnect(dest.slice("connect:".length), value, agentId);
    }
    if (dest.toLowerCase().startsWith("admin:")) {
      return await submitAdmin(dest.slice("admin:".length), value);
    }
    if (dest.toLowerCase().startsWith("vault:")) {
      const rest = dest.slice("vault:".length);
      const colon = rest.indexOf(":");
      if (colon <= 0) {
        return { ok: false, label: dest, error: "vault destination needs owner:name" };
      }
      const ownerKind = rest.slice(0, colon);
      const name = rest.slice(colon + 1);
      return await submitVault(ownerKind, name, value, agentId);
    }
    return { ok: false, label: dest, error: `Unknown destination "${dest}"` };
  } catch (err) {
    return {
      ok: false,
      label: dest,
      error: err instanceof Error ? err.message : "Save failed",
    };
  }
}

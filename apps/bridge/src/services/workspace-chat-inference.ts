import type { AiAgent } from "./agents/types.js";
import {
  GODMODE_AUTO_MODEL_ID,
  GODMODE_AUTO_SECRET_ID,
  GODMODE_AUTO_TRANSPORT,
  isGodModeAutoModelId,
  isGodModeAutoSecretId,
} from "./godmode-inference-supply.js";
import {
  USER_AUTO_MODEL_ID,
  USER_AUTO_SECRET_ID,
  USER_AUTO_TRANSPORT,
  isUserAutoModelId,
  isUserAutoSecretId,
  isUserAutoTransport,
} from "./user-inference-supply.js";

function configWantsPlatformAuto(
  config: AiAgent["config"] | null | undefined
): boolean {
  const cfg = config ?? {};
  const apiKeyRef =
    typeof cfg.apiKeyRef === "string" ? cfg.apiKeyRef : "";
  const model = typeof cfg.model === "string" ? cfg.model : "";
  const transport =
    typeof cfg.transport === "string" ? cfg.transport : "";
  if (
    isUserAutoSecretId(apiKeyRef) ||
    isUserAutoModelId(model) ||
    isUserAutoTransport(transport) ||
    cfg.userAuto === true
  ) {
    return false;
  }
  return (
    isGodModeAutoSecretId(apiKeyRef) ||
    isGodModeAutoModelId(model) ||
    transport === GODMODE_AUTO_TRANSPORT ||
    cfg.godmodeAuto === true
  );
}

function configWantsUserAuto(
  config: AiAgent["config"] | null | undefined
): boolean {
  const cfg = config ?? {};
  const apiKeyRef =
    typeof cfg.apiKeyRef === "string" ? cfg.apiKeyRef : "";
  const model = typeof cfg.model === "string" ? cfg.model : "";
  const transport =
    typeof cfg.transport === "string" ? cfg.transport : "";
  return (
    isUserAutoSecretId(apiKeyRef) ||
    isUserAutoModelId(model) ||
    isUserAutoTransport(transport) ||
    cfg.userAuto === true
  );
}

function isLocalishBackend(backend: string): boolean {
  return backend === "local" || backend === "remote";
}

/** Inference-binding keys copied from Intelligence onto a chat agent for one turn. */
const INFERENCE_CONFIG_KEYS = [
  "provider",
  "model",
  "transport",
  "apiKeyRef",
  "baseUrl",
  "openrouter",
  "groq",
  "zai",
  "godmodeAuto",
  "userAuto",
  "userVaultSupply",
  "godmodeAutoBand",
  "godmodeAutoRosterId",
  "cursorModel",
  "modelId",
] as const;

function pickInferenceConfig(
  source: AiAgent["config"]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of INFERENCE_CONFIG_KEYS) {
    if (key in source && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

/**
 * The model catalog picker writes only to Intelligence. Persona and channel
 * agents often stay on `backend: local`. When the workspace picker has
 * GodMode Auto, User Auto, Cursor, or a provider selected, inherit that
 * binding for the chat turn so the footer selection applies to whoever you
 * are talking to.
 */
export function inheritWorkspaceChatInference(
  agent: AiAgent,
  intelligence: AiAgent | null | undefined
): AiAgent {
  if (!intelligence || agent.id === "intelligence") return agent;
  if (!isLocalishBackend(agent.backend)) return agent;
  if (configWantsPlatformAuto(agent.config) || configWantsUserAuto(agent.config)) {
    return agent;
  }

  const intelCfg = intelligence.config ?? {};
  const agentCfg = agent.config ?? {};

  // Cursor catalog model is often literally "auto", which also matches the
  // GodMode Auto model-id helper. Prefer Intelligence's backend kind first.
  if (
    intelligence.backend === "cursor_cloud" ||
    intelligence.backend === "cursor" ||
    intelligence.backend === "cli" ||
    intelligence.backend === "acp"
  ) {
    return {
      ...agent,
      backend: intelligence.backend,
      config: {
        ...agentCfg,
        ...pickInferenceConfig(intelCfg),
      },
    };
  }

  if (configWantsUserAuto(intelCfg)) {
    return {
      ...agent,
      backend: "provider",
      config: {
        ...agentCfg,
        provider: "openai_compatible",
        model: USER_AUTO_MODEL_ID,
        transport: USER_AUTO_TRANSPORT,
        apiKeyRef: USER_AUTO_SECRET_ID,
        godmodeAuto: false,
        userAuto: true,
        baseUrl: undefined,
        openrouter: undefined,
        groq: undefined,
      },
    };
  }

  if (configWantsPlatformAuto(intelCfg)) {
    return {
      ...agent,
      backend: "provider",
      config: {
        ...agentCfg,
        provider: "openai_compatible",
        model: GODMODE_AUTO_MODEL_ID,
        transport: GODMODE_AUTO_TRANSPORT,
        apiKeyRef: GODMODE_AUTO_SECRET_ID,
        godmodeAuto: true,
        userAuto: false,
        baseUrl: undefined,
        openrouter: undefined,
        groq: undefined,
      },
    };
  }

  if (intelligence.backend === "provider") {
    return {
      ...agent,
      backend: "provider",
      config: {
        ...agentCfg,
        ...pickInferenceConfig(intelCfg),
      },
    };
  }

  return agent;
}

export function agentConfigWantsGodModeAuto(
  config: AiAgent["config"] | null | undefined
): boolean {
  return configWantsPlatformAuto(config);
}

export function agentConfigWantsUserAuto(
  config: AiAgent["config"] | null | undefined
): boolean {
  return configWantsUserAuto(config);
}

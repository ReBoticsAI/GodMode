import {
  getFreeProvider,
  listActiveFreeProviders,
} from "./registry.js";
import type { FreeProviderDef } from "./types.js";

export type FreeModelListItem = {
  id: string;
  label: string;
};

export type FreeModelsResult = {
  providerId: string;
  label: string;
  connected: boolean;
  models: FreeModelListItem[];
  strategy: FreeProviderDef["freeModels"]["kind"];
};

function staticModels(def: FreeProviderDef): FreeModelListItem[] {
  if (def.freeModels.kind !== "static") return [];
  return def.freeModels.models.map((m) => ({ id: m.id, label: m.label }));
}

/**
 * Static catalog free / featured models (seed / docs).
 * Admin UI Free models column uses live Probe + free signals instead.
 */
export function listFreeModelsForProvider(
  providerId: string,
  opts?: { connected?: boolean }
): FreeModelsResult | null {
  const def = getFreeProvider(providerId);
  if (!def || def.retired) return null;
  const connected = opts?.connected ?? false;
  let models: FreeModelListItem[] = [];
  if (connected || def.auth === "local" || def.auth === "none") {
    switch (def.freeModels.kind) {
      case "static":
        models = staticModels(def);
        break;
      case "openrouter_free":
        models = [
          { id: "openrouter/free", label: "OpenRouter free router" },
          { id: "*:free", label: "Any :free route" },
        ];
        break;
      case "catalog_endpoint":
      case "none":
        models = [];
        break;
    }
  }
  return {
    providerId: def.id,
    label: def.label,
    connected,
    models,
    strategy: def.freeModels.kind,
  };
}

export function listAllFreeModelsSnapshots(
  connectedIds: Set<string> | string[]
): FreeModelsResult[] {
  const connected =
    connectedIds instanceof Set
      ? connectedIds
      : new Set(connectedIds.map((s) => s.trim()).filter(Boolean));
  return listActiveFreeProviders()
    .filter((p) => p.auth !== "local" || connected.has("local"))
    .map((p) =>
      listFreeModelsForProvider(p.id, {
        connected: connected.has(p.id) || p.auth === "none",
      })
    )
    .filter((r): r is FreeModelsResult => r != null);
}

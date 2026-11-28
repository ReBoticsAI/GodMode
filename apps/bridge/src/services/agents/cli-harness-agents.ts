/**
 * Idempotent Directory Agents for CLI coding harnesses (OpenCode, Claude Code, …).
 */
import type { AppDatabase } from "../../db.js";
import { createAgent, getAgent, updateAgent } from "./agents-db.js";
import {
  CLI_HARNESS_CATALOG,
  type CliHarnessEntry,
} from "./cli-harness-catalog.js";

export type AgentTemplateInput = {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  backend: "cli" | "acp" | "cursor" | "local" | "provider" | "remote" | "cursor_cloud";
  systemPrompt?: string;
  toolAllow?: string[] | null;
  config?: Record<string, unknown>;
  parentId?: string | null;
  team?: string | null;
};

function templateFromHarness(entry: CliHarnessEntry): AgentTemplateInput {
  return {
    id: entry.agentId,
    name: entry.agentName,
    description: entry.description,
    icon: entry.agentIcon,
    backend: entry.backend,
    systemPrompt:
      `You are ${entry.agentName}, a GodMode Agent backed by the ${entry.label} CLI harness. ` +
      "GodMode owns this chat thread; the CLI owns tools and model subscription. " +
      "Follow-up messages resume the same CLI session when possible.",
    toolAllow: [],
    parentId: "intelligence",
    team: "cli-harness",
    config: {
      cliHarnessId: entry.id,
      command: entry.command,
      args: entry.argsTemplate,
      model: entry.defaultModel,
      knowsUser: false,
      codeAccess: true,
    },
  };
}

/**
 * Create or refresh a Directory agent from a template. Idempotent:
 * existing rows keep id; backend/config/name/description are updated to match
 * the template so Marketplace reinstall stays current.
 */
export function ensureAgentFromTemplate(
  db: AppDatabase,
  template: AgentTemplateInput
): { agentId: string; created: boolean } {
  if (!getAgent(db, "intelligence")) {
    throw new Error("Intelligence agent required before seeding CLI harness agents");
  }
  const existing = getAgent(db, template.id);
  if (!existing) {
    createAgent(db, {
      id: template.id,
      name: template.name,
      description: template.description,
      icon: template.icon,
      backend: template.backend,
      systemPrompt: template.systemPrompt,
      toolAllow: template.toolAllow ?? [],
      parentId: template.parentId ?? "intelligence",
      team: template.team ?? "cli-harness",
      config: template.config ?? {},
    });
    return { agentId: template.id, created: true };
  }

  // Drop Inference Auto / provider residue so CLI agents stay on CliBackend.
  const cleanedExisting = { ...(existing.config ?? {}) } as Record<string, unknown>;
  for (const key of [
    "apiKeyRef",
    "transport",
    "godmodeAuto",
    "userAuto",
    "godmodeAutoBand",
    "godmodeAutoRosterId",
    "provider",
    "harnessProfileId",
    "baseUrl",
    "openrouter",
    "groq",
  ]) {
    delete cleanedExisting[key];
  }
  updateAgent(db, template.id, {
    name: template.name,
    description: template.description ?? existing.description,
    icon: template.icon ?? existing.icon,
    backend: template.backend,
    systemPrompt: template.systemPrompt ?? existing.systemPrompt,
    toolAllow: template.toolAllow ?? existing.toolAllow,
    config: {
      ...cleanedExisting,
      ...(template.config ?? {}),
    },
    parentId: template.parentId ?? existing.parentId,
    team: template.team ?? existing.team,
  });
  return { agentId: template.id, created: false };
}

export function seedCliHarnessAgents(db: AppDatabase): {
  created: string[];
  updated: string[];
} {
  const created: string[] = [];
  const updated: string[] = [];
  if (!getAgent(db, "intelligence")) {
    return { created, updated };
  }
  for (const entry of CLI_HARNESS_CATALOG) {
    const result = ensureAgentFromTemplate(db, templateFromHarness(entry));
    if (result.created) created.push(result.agentId);
    else updated.push(result.agentId);
  }
  return { created, updated };
}

export function cliHarnessAgentTemplates(): AgentTemplateInput[] {
  return CLI_HARNESS_CATALOG.map(templateFromHarness);
}

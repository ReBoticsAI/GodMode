/**
 * Catalog of CLI coding harnesses used as full GodMode Agents.
 * Implementation detail for agent.config.cliHarnessId — not a separate product type.
 */

export type CliHarnessId =
  | "opencode"
  | "claude_code"
  | "cursor"
  | "codex"
  | "antigravity_cli";

/** Legacy Gemini CLI catalog id; resolves to antigravity_cli. */
export const LEGACY_GEMINI_CLI_HARNESS_ID = "gemini_cli";

export type CliHarnessBackend = "cli" | "acp" | "cursor";

export type CliHarnessProbeStatus =
  | "connected"
  | "needs_vault"
  | "not_installed"
  | "unknown";

export interface CliHarnessEntry {
  id: CliHarnessId;
  label: string;
  description: string;
  backend: CliHarnessBackend;
  /** Binary name on PATH (or override via agent config.command). */
  command: string;
  /** Default argv templates. Placeholders: {{prompt}}, {{model}}, {{session}}. */
  argsTemplate: string[];
  /** Extra args when resuming an existing session ({{session}} required). */
  resumeArgsTemplate?: string[];
  /** Env var names to set from Vault when local login is missing. */
  envKeyNames: string[];
  vaultSecretName: string;
  vaultSecretId: string;
  /** argv for a cheap auth/install probe (no network model call when possible). */
  probeArgs: string[];
  defaultModel?: string;
  docsUrl?: string;
  /** Seeded Directory agent id / display name. */
  agentId: string;
  agentName: string;
  agentIcon: string;
}

export const CLI_HARNESS_CATALOG: readonly CliHarnessEntry[] = [
  {
    id: "opencode",
    label: "OpenCode",
    description:
      "OpenCode CLI coding harness. Free-tier models (e.g. big-pickle) run via the CLI, not HTTP Console.",
    backend: "cli",
    command: "opencode",
    argsTemplate: [
      "run",
      "--format",
      "json",
      "-m",
      "{{model}}",
      "--auto",
      "{{prompt}}",
    ],
    resumeArgsTemplate: [
      "run",
      "--format",
      "json",
      "-s",
      "{{session}}",
      "-m",
      "{{model}}",
      "--auto",
      "{{prompt}}",
    ],
    envKeyNames: ["OPENCODE_API_KEY", "OPENCODE_CONSOLE_API_KEY"],
    vaultSecretName: "opencode_console_api_key",
    vaultSecretId: "opencode-console-api-key",
    probeArgs: ["--version"],
    defaultModel: "opencode/big-pickle",
    docsUrl: "https://opencode.ai",
    agentId: "cli-opencode",
    agentName: "OpenCode",
    agentIcon: "terminal",
  },
  {
    id: "claude_code",
    label: "Claude Code",
    description: "Anthropic Claude Code via ACP (preferred) or CLI.",
    backend: "acp",
    command: "npx",
    argsTemplate: ["-y", "@anthropic-ai/claude-code", "--acp"],
    envKeyNames: ["ANTHROPIC_API_KEY"],
    vaultSecretName: "anthropic_api_key",
    vaultSecretId: "anthropic-api-key",
    probeArgs: ["-y", "@anthropic-ai/claude-code", "--version"],
    docsUrl: "https://docs.anthropic.com/en/docs/claude-code",
    agentId: "cli-claude",
    agentName: "Claude Code",
    agentIcon: "bot",
  },
  {
    id: "cursor",
    label: "Cursor",
    description: "Cursor CLI contractor (cursor-agent) with session resume.",
    backend: "cursor",
    command: "cursor-agent",
    argsTemplate: ["-p", "--output-format", "json", "--trust", "{{prompt}}"],
    resumeArgsTemplate: [
      "-p",
      "--output-format",
      "json",
      "--trust",
      "--resume",
      "{{session}}",
      "{{prompt}}",
    ],
    envKeyNames: ["CURSOR_API_KEY"],
    vaultSecretName: "cursor_api_key",
    vaultSecretId: "cursor-api-key",
    probeArgs: ["status"],
    defaultModel: "auto",
    docsUrl: "https://cursor.com",
    agentId: "cli-cursor",
    agentName: "Cursor",
    agentIcon: "sparkles",
  },
  {
    id: "codex",
    label: "Codex",
    description: "OpenAI Codex CLI coding harness.",
    backend: "cli",
    command: "codex",
    argsTemplate: ["exec", "{{prompt}}"],
    resumeArgsTemplate: ["exec", "--session", "{{session}}", "{{prompt}}"],
    envKeyNames: ["OPENAI_API_KEY", "CODEX_API_KEY"],
    vaultSecretName: "codex_api_key",
    vaultSecretId: "codex-api-key",
    probeArgs: ["--version"],
    docsUrl: "https://openai.com/codex",
    agentId: "cli-codex",
    agentName: "Codex",
    agentIcon: "code",
  },
  {
    id: "antigravity_cli",
    label: "Antigravity",
    description:
      "Google Antigravity CLI coding harness (agy). Replaces the deprecated Gemini CLI consumer path.",
    backend: "cli",
    command: "agy",
    // Headless print mode. --mode=auto approves workspace edits / safe sandboxed
    // commands where available (falls back to default when auto is unsupported).
    argsTemplate: ["--print", "{{prompt}}", "--mode=auto"],
    resumeArgsTemplate: [
      "--print",
      "{{prompt}}",
      "--conversation",
      "{{session}}",
      "--mode=auto",
    ],
    // Consumer Antigravity prefers Google login / keyring; Vault keys still help
    // enterprise / API-key paths when present.
    envKeyNames: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY"],
    vaultSecretName: "gemini_api_key",
    vaultSecretId: "gemini-api-key",
    probeArgs: ["--version"],
    docsUrl: "https://antigravity.google/docs/cli/",
    // Keep Directory agent id stable for existing installs; display name is Antigravity.
    agentId: "cli-gemini",
    agentName: "Antigravity",
    agentIcon: "sparkle",
  },
] as const;

const BY_ID = new Map(CLI_HARNESS_CATALOG.map((e) => [e.id, e]));
const BY_AGENT_ID = new Map(CLI_HARNESS_CATALOG.map((e) => [e.agentId, e]));

export function getCliHarness(id: string | null | undefined): CliHarnessEntry | null {
  if (!id?.trim()) return null;
  const key = id.trim();
  if (key === LEGACY_GEMINI_CLI_HARNESS_ID) {
    return BY_ID.get("antigravity_cli") ?? null;
  }
  return BY_ID.get(key as CliHarnessId) ?? null;
}

export function getCliHarnessByAgentId(
  agentId: string | null | undefined
): CliHarnessEntry | null {
  if (!agentId?.trim()) return null;
  return BY_AGENT_ID.get(agentId.trim()) ?? null;
}

export function listCliHarnesses(): CliHarnessEntry[] {
  return [...CLI_HARNESS_CATALOG];
}

export function interpolateHarnessArgs(
  template: string[],
  vars: Record<string, string>
): string[] {
  return template.map((part) =>
    part.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key] ?? "")
  );
}

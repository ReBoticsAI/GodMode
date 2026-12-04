/**
 * Signed-in agent surface navigation.
 *
 * The visitor guide has a narrow surface set. Signed-in agents need the whole
 * shell: Directory tabs, Vault detail, and Canvas stages. The client applies
 * `uiAction: { type: "open_surface", tab }` from any tool result, so this
 * module only owns the allowlist and the payload.
 */

export type AgentOpenSurfaceTarget = {
  id: string;
  label: string;
  aliases?: readonly string[];
};

export const AGENT_OPEN_SURFACE_TARGETS: readonly AgentOpenSurfaceTarget[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "chat", label: "Intelligence chat", aliases: ["intelligence"] },
  { id: "tasks", label: "Tasks" },
  { id: "calendar", label: "Calendar" },
  { id: "contacts", label: "Contacts" },
  {
    id: "personal-vault",
    label: "Vault",
    aliases: ["vault", "personal vault"],
  },
  {
    id: "platform-vault",
    label: "Platform Vault",
    aliases: ["platform vault", "cloud vault"],
  },
  {
    id: "api-keys",
    label: "Vault API keys",
    aliases: ["api keys", "vault api keys"],
  },
  { id: "notebooks", label: "Notebooks", aliases: ["notebook"] },
  { id: "wiki", label: "Wiki" },
  { id: "marketplace", label: "Marketplace" },
  { id: "settings", label: "Settings" },
  { id: "shared", label: "Shared" },
  { id: "records", label: "Records" },
  { id: "bank", label: "Bank" },
  { id: "admin", label: "Admin" },
  {
    id: "inference-supply",
    label: "Inference supply",
    aliases: ["inference supply", "inference"],
  },
  { id: "workflows", label: "Workflows" },
  { id: "hooks", label: "Hooks" },
  { id: "schedules", label: "Schedules" },
  { id: "events", label: "Events" },
  { id: "benchmarks", label: "Benchmarks", aliases: ["bench"] },
  { id: "knowledge", label: "Knowledge" },
  { id: "agents", label: "Agents" },
  { id: "users", label: "Profile", aliases: ["profile", "account"] },
  { id: "releases", label: "Releases" },
  { id: "notifications", label: "Notifications" },
  { id: "write", label: "Write canvas", aliases: ["coding", "code"] },
  { id: "image", label: "Image canvas", aliases: ["images"] },
  { id: "video", label: "Video canvas", aliases: ["videos"] },
  { id: "audio", label: "Audio canvas", aliases: ["audio studio"] },
  { id: "browser", label: "Browser canvas", aliases: ["browser use"] },
  { id: "computer", label: "Computer canvas", aliases: ["computer use"] },
  { id: "terminal", label: "Terminal canvas", aliases: ["shell"] },
] as const;

export const AGENT_OPEN_SURFACE_IDS = AGENT_OPEN_SURFACE_TARGETS.map(
  (target) => target.id
);

function normalizeSurfaceId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");
}

export type AgentOpenSurfaceResolution =
  | {
      ok: true;
      message: string;
      uiAction: {
        type: "open_surface";
        tab: string;
        label: string;
        force: true;
        vault?: string;
        sub?: string;
      };
    }
  | { ok: false; error: string };

export function resolveAgentOpenSurface(input: {
  surface?: unknown;
  vault?: unknown;
  sub?: unknown;
  label?: unknown;
}): AgentOpenSurfaceResolution {
  const raw =
    typeof input.surface === "string" ? normalizeSurfaceId(input.surface) : "";
  if (!raw) {
    return {
      ok: false,
      error: `surface is required. Use one of: ${AGENT_OPEN_SURFACE_IDS.join(", ")}.`,
    };
  }
  const target = AGENT_OPEN_SURFACE_TARGETS.find(
    (candidate) =>
      candidate.id === raw ||
      candidate.aliases?.some((alias) => normalizeSurfaceId(alias) === raw)
  );
  if (!target) {
    return {
      ok: false,
      error: `Unknown surface "${raw}". Use one of: ${AGENT_OPEN_SURFACE_IDS.join(", ")}.`,
    };
  }
  const requestedLabel =
    typeof input.label === "string" && input.label.trim()
      ? input.label.trim()
      : target.label;
  const vault =
    typeof input.vault === "string" && input.vault.trim()
      ? input.vault.trim()
      : undefined;
  const sub =
    typeof input.sub === "string" && input.sub.trim()
      ? input.sub.trim()
      : undefined;
  return {
    ok: true,
    message: `Opened ${requestedLabel}.`,
    uiAction: {
      type: "open_surface",
      tab: target.id,
      label: requestedLabel,
      force: true,
      ...(vault ? { vault } : {}),
      ...(sub ? { sub } : {}),
    },
  };
}

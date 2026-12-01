import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  fetchAiSecrets,
  fetchCliHarnesses,
  fetchSharedModels,
  probeCliHarness,
  type AgentBackendKind,
  type AiAgent,
  type AiSecret,
  type CliHarnessInfo,
  type CliHarnessProbeResult,
  type SharedModel,
} from "@/api";
import { platformVaultSettingsHref } from "@/lib/navigation";
import { cn } from "@/lib/utils";

function harnessProbeBadge(probe: CliHarnessProbeResult | null, loading: boolean) {
  if (loading) {
    return (
      <Badge variant="outline" className="text-[10px]">
        Checking…
      </Badge>
    );
  }
  if (!probe) return null;
  if (probe.status === "connected") {
    return (
      <Badge className="bg-emerald-600/15 text-emerald-700 text-[10px] dark:text-emerald-400">
        Connected
      </Badge>
    );
  }
  if (probe.status === "needs_vault") {
    return (
      <Badge variant="secondary" className="text-[10px]">
        Needs Vault
      </Badge>
    );
  }
  if (probe.status === "not_installed") {
    return (
      <Badge variant="destructive" className="text-[10px]">
        Not installed
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px]">
      Unknown
    </Badge>
  );
}

export function BackendTab({
  agent,
  saveAgent,
}: {
  agent: AiAgent | null;
  saveAgent: (patch: Partial<AiAgent> & Record<string, unknown>) => void;
}) {
  const [secrets, setSecrets] = useState<AiSecret[]>([]);
  const [sharedModels, setSharedModels] = useState<SharedModel[]>([]);
  const [harnesses, setHarnesses] = useState<CliHarnessInfo[]>([]);
  const [probe, setProbe] = useState<CliHarnessProbeResult | null>(null);
  const [probeLoading, setProbeLoading] = useState(false);

  useEffect(() => {
    fetchAiSecrets()
      .then((r) => setSecrets(r.secrets))
      .catch(() => setSecrets([]));
    fetchSharedModels()
      .then((r) => setSharedModels(r.models))
      .catch(() => setSharedModels([]));
    fetchCliHarnesses()
      .then((r) => setHarnesses(r.harnesses))
      .catch(() => setHarnesses([]));
  }, []);

  const cfg = agent?.config ?? {};
  const backend = agent?.backend;
  const harnessId =
    typeof cfg.cliHarnessId === "string" && cfg.cliHarnessId.trim()
      ? cfg.cliHarnessId.trim()
      : backend === "cursor"
        ? "cursor"
        : "";

  useEffect(() => {
    if (!agent || !harnessId) {
      setProbe(null);
      return;
    }
    if (backend !== "cli" && backend !== "acp" && backend !== "cursor") {
      setProbe(null);
      return;
    }
    let cancelled = false;
    setProbeLoading(true);
    probeCliHarness(harnessId, { agentId: agent.id })
      .then((r) => {
        if (!cancelled) setProbe(r);
      })
      .catch(() => {
        if (!cancelled) setProbe(null);
      })
      .finally(() => {
        if (!cancelled) setProbeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agent?.id, harnessId, backend]);

  if (!agent) return <p className="text-xs text-muted-foreground">Select an agent.</p>;

  const applyHarness = (id: string) => {
    const h = harnesses.find((x) => x.id === id);
    if (!h) {
      saveAgent({ config: { ...cfg, cliHarnessId: id } });
      return;
    }
    saveAgent({
      backend: h.backend,
      config: {
        ...cfg,
        cliHarnessId: h.id,
        command: h.command,
        model: h.defaultModel ?? cfg.model,
      },
    });
  };

  const refreshProbe = () => {
    if (!harnessId) return;
    setProbeLoading(true);
    probeCliHarness(harnessId, { agentId: agent.id, refresh: true })
      .then(setProbe)
      .catch(() => setProbe(null))
      .finally(() => setProbeLoading(false));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label className="text-[11px]">Execution backend</Label>
        <Select
          value={backend}
          onValueChange={(v) => saveAgent({ backend: v as AgentBackendKind })}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="local">Local llama-server</SelectItem>
            <SelectItem value="provider">API provider (OpenAI / Anthropic)</SelectItem>
            <SelectItem value="cli">CLI (Claude Code / OpenCode)</SelectItem>
            <SelectItem value="acp">ACP (Agent Client Protocol)</SelectItem>
            <SelectItem value="remote">Remote inference (marketplace endpoint)</SelectItem>
            <SelectItem value="cursor_cloud">Cursor subscription (Composer, Auto…)</SelectItem>
            <SelectItem value="cursor">Grok Build CLI (cursor-agent)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {backend === "remote" && (
        <>
          {sharedModels.length > 0 && (
            <div className="flex flex-col gap-1">
              <Label className="text-[11px]">Shared with me (free)</Label>
              <Select
                value={
                  sharedModels.some((m) => m.endpointId === cfg.endpointId)
                    ? String(cfg.endpointId)
                    : ""
                }
                onValueChange={(v) =>
                  saveAgent({ config: { ...cfg, endpointId: v } })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Pick a model a friend shared" />
                </SelectTrigger>
                <SelectContent>
                  {sharedModels.map((m) => (
                    <SelectItem key={m.endpointId} value={m.endpointId}>
                      {m.baseModelName} — from {m.ownerDisplayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                Free friend-to-friend inference — no credits charged.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Endpoint ID</Label>
            <Input
              className="h-8 text-xs"
              value={String(cfg.endpointId ?? "")}
              onChange={(e) =>
                saveAgent({ config: { ...cfg, endpointId: e.target.value } })
              }
              placeholder="inference endpoint id"
            />
            <p className="text-[10px] text-muted-foreground">
              A shared (free) endpoint, or a metered marketplace endpoint you have
              access to.
            </p>
          </div>
        </>
      )}

      {backend === "local" && (
        <div className="flex flex-col gap-1">
          <Label className="text-[11px]">Model path (optional swap)</Label>
          <Input
            className="h-8 font-mono text-xs"
            value={agent.modelPath ?? ""}
            onChange={(e) => saveAgent({ modelPath: e.target.value || null })}
            placeholder="Leave empty to use the global running model"
          />
          <p className="text-[10px] text-amber-600">
            Changing GGUF restarts the local server (slow on 16GB GPU).
          </p>
        </div>
      )}

      {backend === "provider" && (
        <>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Provider</Label>
            <Select
              value={String(cfg.provider ?? "openai")}
              onValueChange={(v) =>
                saveAgent({ config: { ...cfg, provider: v } })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="openai">OpenAI</SelectItem>
                <SelectItem value="anthropic">Anthropic</SelectItem>
                <SelectItem value="openai_compatible">OpenAI-compatible</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">API key</Label>
            <Select
              value={String(cfg.apiKeyRef ?? "")}
              onValueChange={(v) =>
                saveAgent({ config: { ...cfg, apiKeyRef: v || undefined } })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Select secret" />
              </SelectTrigger>
              <SelectContent>
                {secrets.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.masked})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Model</Label>
            <Input
              className="h-8 text-xs"
              value={String(cfg.model ?? "")}
              onChange={(e) => saveAgent({ config: { ...cfg, model: e.target.value } })}
              placeholder="gpt-4o / claude-sonnet-4-20250514"
            />
          </div>
          {(cfg.provider === "openai_compatible" || !cfg.provider) && (
            <div className="flex flex-col gap-1">
              <Label className="text-[11px]">Base URL</Label>
              <Input
                className="h-8 font-mono text-xs"
                value={String(cfg.baseUrl ?? "")}
                onChange={(e) => saveAgent({ config: { ...cfg, baseUrl: e.target.value } })}
                placeholder="https://api.openai.com/v1"
              />
            </div>
          )}
        </>
      )}

      {(backend === "cli" || backend === "acp" || backend === "cursor") && (
        <div className="flex flex-col gap-2 rounded-md border bg-muted/20 p-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[11px]">CLI harness</Label>
            <div className="flex items-center gap-2">
              {harnessProbeBadge(probe, probeLoading)}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-[10px]"
                onClick={refreshProbe}
                disabled={!harnessId || probeLoading}
              >
                Detect login
              </Button>
            </div>
          </div>
          <Select
            value={harnessId || "__custom__"}
            onValueChange={(v) => {
              if (v == null) return;
              if (v === "__custom__") {
                saveAgent({ config: { ...cfg, cliHarnessId: undefined } });
                return;
              }
              applyHarness(v);
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Pick a harness" />
            </SelectTrigger>
            <SelectContent>
              {harnesses.map((h) => (
                <SelectItem key={h.id} value={h.id}>
                  {h.label}
                </SelectItem>
              ))}
              <SelectItem value="__custom__">Custom command</SelectItem>
            </SelectContent>
          </Select>
          {probe?.detail ? (
            <p className={cn("text-[10px] text-muted-foreground")}>{probe.detail}</p>
          ) : (
            <p className="text-[10px] text-muted-foreground">
              Local Bridge runs the CLI. Connect Vault or run CLI login when status is Needs
              Vault.
            </p>
          )}
          {harnessId === "opencode" && (
            <div className="flex flex-col gap-1">
              <Label className="text-[11px]">OpenCode model</Label>
              <Input
                className="h-8 font-mono text-xs"
                value={String(cfg.model ?? "opencode/big-pickle")}
                onChange={(e) =>
                  saveAgent({ config: { ...cfg, model: e.target.value } })
                }
                placeholder="opencode/big-pickle"
              />
            </div>
          )}
        </div>
      )}

      {(backend === "cli" || backend === "acp") && (
        <>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Command</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.command ?? "")}
              onChange={(e) => saveAgent({ config: { ...cfg, command: e.target.value } })}
              placeholder={backend === "cli" ? "claude" : "npx"}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Args (comma-separated)</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={Array.isArray(cfg.args) ? (cfg.args as string[]).join(", ") : ""}
              onChange={(e) =>
                saveAgent({
                  config: {
                    ...cfg,
                    args: e.target.value
                      .split(",")
                      .map((a) => a.trim())
                      .filter(Boolean),
                  },
                })
              }
              placeholder="-p, {{prompt}}"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Working directory</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.cwd ?? "")}
              onChange={(e) => saveAgent({ config: { ...cfg, cwd: e.target.value } })}
            />
          </div>
        </>
      )}

      {backend === "cursor_cloud" && (
        <>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Model</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.model ?? "auto")}
              onChange={(e) => saveAgent({ config: { ...cfg, model: e.target.value } })}
              placeholder="auto"
            />
            <p className="text-[10px] text-muted-foreground">
              Uses your Cursor subscription via <span className="font-mono">@cursor/sdk</span>.
              Connect in{" "}
              <Link
                to={platformVaultSettingsHref("subscriptions")}
                className="text-primary underline-offset-2 hover:underline"
              >
                Vault → Inference → Subscriptions
              </Link>
              . Common ids:{" "}
              <span className="font-mono">auto</span>,{" "}
              <span className="font-mono">composer-2.5</span>.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Coding workspace</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.workspace ?? "")}
              onChange={(e) =>
                saveAgent({ config: { ...cfg, workspace: e.target.value || undefined } })
              }
              placeholder="Defaults to Bridge repo root"
            />
            <p className="text-[10px] text-muted-foreground">
              Coding root for project <span className="font-mono">settingSources</span>, MCP
              discovery, and SDK cwd. Same role as CLI backend working directory.
            </p>
          </div>
          <p className="rounded-md border bg-muted/20 p-2 text-[10px] text-muted-foreground">
            Manage workspace MCP servers on the Builder{" "}
            <span className="font-medium">MCP</span> node (list, enable/disable, pass-through
            toggle). GodMode tools still run as SDK custom tools; usage bills to your Cursor
            account.
          </p>
        </>
      )}

      {backend === "cursor" && (
        <>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Model</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.model ?? "")}
              onChange={(e) => saveAgent({ config: { ...cfg, model: e.target.value } })}
              placeholder="auto"
            />
            <p className="text-[10px] text-muted-foreground">
              Defaults to <span className="font-mono">auto</span>. Specific models
              (e.g. gpt-5.2, sonnet-4) may require available usage on your Cursor
              account.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Mode</Label>
            <Select
              value={String(cfg.mode ?? "agent")}
              onValueChange={(v) =>
                saveAgent({
                  config: { ...cfg, mode: v === "agent" ? undefined : v },
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="agent">Agent (read/write/run)</SelectItem>
                <SelectItem value="plan">Plan (read-only)</SelectItem>
                <SelectItem value="ask">Ask (read-only Q&amp;A)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Isolation</Label>
            <Select
              value={cfg.worktree === false ? "live" : "worktree"}
              onValueChange={(v) =>
                saveAgent({ config: { ...cfg, worktree: v === "worktree" } })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="worktree">Isolated git worktree (safe)</SelectItem>
                <SelectItem value="live">Live working tree</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">
              Worktree runs the agent in a throwaway branch under
              <span className="font-mono"> ~/.cursor/worktrees</span> so your live
              files are never touched.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Workspace directory</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={String(cfg.workspace ?? "")}
              onChange={(e) =>
                saveAgent({ config: { ...cfg, workspace: e.target.value } })
              }
              placeholder="(defaults to bridge working directory)"
            />
          </div>
          <p className="rounded-md border bg-muted/20 p-2 text-[10px] text-muted-foreground">
            Requires the Grok Build CLI (<span className="font-mono">cursor-agent</span>)
            installed and authenticated on the bridge machine (
            <span className="font-mono">cursor-agent login</span> or{" "}
            <span className="font-mono">CURSOR_API_KEY</span>).
          </p>
        </>
      )}

      <div className="rounded-md border bg-muted/20 p-2">
        <Label className="text-[11px]">API secrets (platform-wide)</Label>
        <p className="mt-1 text-[10px] text-muted-foreground">
          Shared keys for provider backends. Manage in{" "}
          <Link to="/settings" className="text-primary underline-offset-2 hover:underline">
            Settings → AI platform secrets
          </Link>
          .
        </p>
        {secrets.length > 0 && (
          <ul className="mt-2 space-y-1 text-[10px] text-muted-foreground">
            {secrets.map((s) => (
              <li key={s.id}>
                {s.name} <span className="font-mono">{s.masked}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { CheckIcon, PlayIcon, RotateCwIcon, Undo2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useKnowledgeAgentId } from "@/lib/knowledge-agent";
import {
  approveReflectionProposal,
  fetchAgentReflection,
  fetchModelCatalog,
  fetchReflectionProposals,
  fetchRsiAutonomy,
  fetchRsiRuns,
  patchAgentReflection,
  patchRsiAutonomy,
  rejectReflectionProposal,
  rollbackRsiRun,
  runAgentReflection,
  runRsiCycle,
  selectIntelligenceModel,
  type AgentReflectionConfig,
  type CatalogModel,
  type ReflectionProposal,
  type RsiAutonomyConfig,
  type RsiRun,
} from "@/api";

export function ReflectionPanel() {
  const activeAgentId = useKnowledgeAgentId();
  const [config, setConfig] = useState<AgentReflectionConfig | null>(null);
  const [proposals, setProposals] = useState<ReflectionProposal[]>([]);
  const [running, setRunning] = useState(false);
  const [rsi, setRsi] = useState<RsiAutonomyConfig | null>(null);
  const [rsiRuns, setRsiRuns] = useState<RsiRun[]>([]);
  const [rsiBusy, setRsiBusy] = useState(false);
  const [models, setModels] = useState<CatalogModel[]>([]);

  const load = useCallback(() => {
    fetchAgentReflection(activeAgentId)
      .then((r) => setConfig(r.reflection))
      .catch(() => setConfig(null));
    fetchReflectionProposals(activeAgentId, "pending")
      .then((r) => setProposals(r.proposals))
      .catch(() => setProposals([]));
    fetchRsiAutonomy()
      .then((r) => setRsi(r.autonomy))
      .catch(() => setRsi(null));
    fetchRsiRuns(5)
      .then((r) => setRsiRuns(r.runs))
      .catch(() => setRsiRuns([]));
    fetchModelCatalog()
      .then((r) => setModels(r.models))
      .catch(() => setModels([]));
  }, [activeAgentId]);

  const saveRsi = (patch: Partial<RsiAutonomyConfig>) => {
    void patchRsiAutonomy(patch).then((r) => setRsi(r.autonomy));
  };

  const selectRsiModel = (modelId: string) => {
    if (!rsi) return;
    if (modelId === "auto") {
      setRsi({ ...rsi, modelId: null });
      saveRsi({ modelId: null });
      return;
    }
    const model = models.find((entry) => entry.id === modelId);
    if (!model) return;
    setRsi({ ...rsi, modelId });
    void selectIntelligenceModel({
      id: model.id,
      source: model.source,
      path: model.path,
      model: model.model,
      provider: model.provider,
      transport: model.transport,
      endpointId: model.endpointId,
    }).then(
      () => saveRsi({ modelId }),
      () => setRsi((current) => (current ? { ...current, modelId: null } : current))
    );
  };

  const toggleRsiKind = (kind: "memory" | "rule" | "skill", on: boolean) => {
    if (!rsi) return;
    const allowKinds = on
      ? Array.from(new Set([...rsi.allowKinds, kind]))
      : rsi.allowKinds.filter((value) => value !== kind);
    const next = allowKinds.length ? allowKinds : (["memory"] as const);
    setRsi({ ...rsi, allowKinds: [...next] });
    saveRsi({ allowKinds: [...next] });
  };

  const runRsi = () => {
    setRsiBusy(true);
    void runRsiCycle()
      .then(() => {
        load();
      })
      .finally(() => setRsiBusy(false));
  };

  const rollbackLatest = () => {
    const latest = rsiRuns.find(
      (run) => run.status === "ok" || run.status === "partial"
    );
    if (!latest) return;
    setRsiBusy(true);
    void rollbackRsiRun(latest.id)
      .then(() => load())
      .finally(() => setRsiBusy(false));
  };

  useEffect(() => {
    load();
  }, [load]);

  const save = (patch: Partial<AgentReflectionConfig>) => {
    void patchAgentReflection(activeAgentId, patch).then((r) => setConfig(r.reflection));
  };

  const reflectNow = () => {
    setRunning(true);
    void runAgentReflection(activeAgentId)
      .then(() => {
        setTimeout(load, 3000);
      })
      .finally(() => setRunning(false));
  };

  if (!config) {
    return <p className="p-3 text-sm text-muted-foreground">Loading reflection settings…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Reflection</CardTitle>
          <CardDescription className="text-[11px]">
            Periodic self-review using the main model. The agent reads recent chats and work,
            then creates or updates its own Rules, Memories, Skills, Artifacts, and Workflows.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="reflection-enabled" className="text-xs">
              Enabled
            </Label>
            <Switch
              id="reflection-enabled"
              checked={config.enabled}
              onCheckedChange={(v) => {
                setConfig({ ...config, enabled: v });
                save({ enabled: v });
              }}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label className="text-xs">Apply mode</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={config.mode === "approval" ? "default" : "outline"}
                className="text-xs"
                onClick={() => save({ mode: "approval" })}
              >
                Approval
              </Button>
              <Button
                type="button"
                size="sm"
                variant={config.mode === "auto" ? "default" : "outline"}
                className="text-xs"
                onClick={() => save({ mode: "auto" })}
              >
                Auto-apply
              </Button>
            </div>
          </div>

          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs font-medium">Scheduled</Label>
              <Switch
                checked={config.schedule.enabled}
                onCheckedChange={(v) =>
                  save({ schedule: { ...config.schedule, enabled: v } })
                }
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label className="text-[10px] text-muted-foreground">Cron</Label>
                <Input
                  className="h-8 font-mono text-xs"
                  value={config.schedule.cron}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      schedule: { ...config.schedule, cron: e.target.value },
                    })
                  }
                  onBlur={() => save({ schedule: config.schedule })}
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">Timezone</Label>
                <Input
                  className="h-8 text-xs"
                  value={config.schedule.timezone}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      schedule: { ...config.schedule, timezone: e.target.value },
                    })
                  }
                  onBlur={() => save({ schedule: config.schedule })}
                />
              </div>
            </div>
          </div>

          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs font-medium">Idle trigger</Label>
              <Switch
                checked={config.idle.enabled}
                onCheckedChange={(v) => save({ idle: { ...config.idle, enabled: v } })}
              />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground">After minutes idle</Label>
              <Input
                type="number"
                className="h-8 w-24 text-xs"
                value={config.idle.afterMinutes}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    idle: { ...config.idle, afterMinutes: Number(e.target.value) || 30 },
                  })
                }
                onBlur={() => save({ idle: config.idle })}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={running} onClick={reflectNow}>
              {running ? "Queued…" : "Reflect now"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={load}>
              <RotateCwIcon className="size-3.5" />
            </Button>
          </div>

          {config.lastRunAt && (
            <p className="text-[10px] text-muted-foreground">
              Last run: {config.lastRunAt}
              {config.lastSummary ? ` — ${config.lastSummary.slice(0, 160)}…` : ""}
            </p>
          )}
        </CardContent>
      </Card>

      {rsi && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">RSI autonomy</CardTitle>
            <CardDescription className="text-[11px]">
              Workspace self-improvement loop. Auto mode runs reflection, applies
              allowlisted changes, and records an auditable run. When the local model
              is down it falls back to User Inference Auto, or GodMode Inference Auto
              for admins. Kill switch and daily budget apply to every run.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {(["off", "propose", "auto"] as const).map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={rsi.mode === mode ? "default" : "outline"}
                  className="text-xs capitalize"
                  onClick={() => {
                    setRsi({ ...rsi, mode });
                    saveRsi({ mode });
                  }}
                >
                  {mode}
                </Button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rsi-kill" className="text-xs">
                Kill switch
              </Label>
              <Switch
                id="rsi-kill"
                checked={rsi.killSwitch}
                onCheckedChange={(v) => {
                  setRsi({ ...rsi, killSwitch: v });
                  saveRsi({ killSwitch: v });
                }}
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label className="text-[10px] text-muted-foreground">
                  Max runs per day
                </Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={rsi.maxRunsPerDay}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      maxRunsPerDay: Number(e.target.value) || 1,
                    })
                  }
                  onBlur={() => saveRsi({ maxRunsPerDay: rsi.maxRunsPerDay })}
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">
                  Max applies per run
                </Label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={rsi.maxApplyPerRun}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      maxApplyPerRun: Number(e.target.value) || 0,
                    })
                  }
                  onBlur={() => saveRsi({ maxApplyPerRun: rsi.maxApplyPerRun })}
                />
              </div>
            </div>

            <div>
              <Label className="text-[10px] text-muted-foreground">
                Reflection model
              </Label>
              <Select
                value={rsi.modelId ?? "auto"}
                onValueChange={(value) => selectRsiModel(value ?? "auto")}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    Auto (local, then Inference Auto)
                  </SelectItem>
                  {models.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[10px] text-muted-foreground">
                A specific model uses the same model as chat and updates the
                Intelligence selection.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <Label className="text-[10px] text-muted-foreground">
                  Bench suite id
                </Label>
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="bench-router-trivial"
                  value={rsi.benchSuiteId ?? ""}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      benchSuiteId: e.target.value.trim() || null,
                    })
                  }
                  onBlur={() => saveRsi({ benchSuiteId: rsi.benchSuiteId })}
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">
                  Regression tolerance
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1"
                  className="h-8 text-xs"
                  value={rsi.benchRegressionTolerance}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      benchRegressionTolerance: Number(e.target.value) || 0,
                    })
                  }
                  onBlur={() =>
                    saveRsi({
                      benchRegressionTolerance:
                        rsi.benchRegressionTolerance,
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">
                  Auto-apply kinds
                </Label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(["memory", "rule", "skill"] as const).map((kind) => (
                    <label
                      key={kind}
                      className="flex items-center gap-1 text-[10px] capitalize text-muted-foreground"
                    >
                      <input
                        type="checkbox"
                        checked={rsi.allowKinds.includes(kind)}
                        onChange={(e) => toggleRsiKind(kind, e.target.checked)}
                      />
                      {kind}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-lg border p-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="rsi-schedule" className="text-xs">
                  Scheduled run
                </Label>
                <Switch
                  id="rsi-schedule"
                  checked={rsi.schedule.enabled}
                  onCheckedChange={(v) => {
                    setRsi({ ...rsi, schedule: { ...rsi.schedule, enabled: v } });
                    saveRsi({ schedule: { ...rsi.schedule, enabled: v } });
                  }}
                />
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Input
                  className="h-8 font-mono text-xs"
                  value={rsi.schedule.cron}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      schedule: { ...rsi.schedule, cron: e.target.value },
                    })
                  }
                  onBlur={() => saveRsi({ schedule: rsi.schedule })}
                />
                <Input
                  className="h-8 text-xs"
                  value={rsi.schedule.timezone}
                  onChange={(e) =>
                    setRsi({
                      ...rsi,
                      schedule: { ...rsi.schedule, timezone: e.target.value },
                    })
                  }
                  onBlur={() => saveRsi({ schedule: rsi.schedule })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rsi-file-issues" className="text-xs">
                File capability-gap issues
              </Label>
              <Switch
                id="rsi-file-issues"
                checked={rsi.fileCapabilityIssues}
                onCheckedChange={(v) => {
                  setRsi({ ...rsi, fileCapabilityIssues: v });
                  saveRsi({ fileCapabilityIssues: v });
                }}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={rsiBusy} onClick={runRsi}>
                <PlayIcon className="size-3.5" /> Run cycle
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rsiBusy || !rsiRuns.length}
                onClick={rollbackLatest}
              >
                <Undo2Icon className="size-3.5" /> Rollback latest
              </Button>
            </div>

            <div className="flex flex-col gap-1">
              {rsiRuns.length === 0 && (
                <p className="text-xs text-muted-foreground">No RSI runs yet.</p>
              )}
              {rsiRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1 text-[10px]"
                >
                  <Badge variant="outline">{run.status}</Badge>
                  <span className="text-muted-foreground">{run.started_at}</span>
                  <span>{run.applied_count} applied</span>
                  <span>{run.proposal_count} proposed</span>
                  {run.error && (
                    <span className="text-destructive">{run.error.slice(0, 80)}</span>
                  )}
                </div>
              ))}
            </div>

            {rsi.lastRunAt && (
              <p className="text-[10px] text-muted-foreground">
                Last run: {rsi.lastRunAt}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {config.mode === "approval" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Staged proposals</CardTitle>
            <CardDescription className="text-[11px]">
              Updates and deletes staged by reflection for your approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {proposals.length === 0 && (
              <p className="text-sm text-muted-foreground">No pending proposals.</p>
            )}
            {proposals.map((p) => (
              <div key={p.id} className="flex items-start gap-2 rounded-lg border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="outline" className="text-[10px]">
                      {p.kind}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {p.action}
                    </Badge>
                    {p.target_id && (
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {p.target_id}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    {p.payload_json.slice(0, 120)}
                    {p.payload_json.length > 120 ? "…" : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void approveReflectionProposal(p.id).then(load)}
                >
                  <CheckIcon className="text-emerald-500" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void rejectReflectionProposal(p.id).then(load)}
                >
                  <XIcon className="text-destructive" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

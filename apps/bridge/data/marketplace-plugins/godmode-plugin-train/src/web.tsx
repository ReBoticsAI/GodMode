import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { GodModeWebPluginApi, GodModeWebPluginRegister } from "@godmode/plugin-api";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Input,
  Label,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
} from "@godmode/web-host";

type TrainingJob = {
  id: string;
  adapter_id: string;
  status: string;
  config_json: string;
  log: string;
  progress: number;
  error: string | null;
  created_at: string;
};

type Dataset = {
  id: string;
  name: string;
  path: string;
  row_count: number;
};

type TrainerBackend = {
  id: string;
  kind: string;
  label: string;
  description?: string;
  available: boolean;
  supportsBudget?: boolean;
};

type ResearchRun = {
  id: string;
  name: string;
  status: string;
  budget_seconds: number;
  metric_name: string;
  metric_direction: string;
  best_metric: number | null;
  created_at: string;
  updated_at: string;
};

async function apiFetch<T>(
  path: string,
  init?: RequestInit,
  opts?: { confirmationId?: string; idempotencyKey?: string }
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init?.body ? { "Content-Type": "application/json" } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (opts?.confirmationId) headers["X-Kernel-Confirmation"] = opts.confirmationId;
  if (opts?.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;

  const res = await fetch(path.startsWith("/api/") ? path : `/api${path}`, {
    credentials: "include",
    ...init,
    headers,
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const details =
      body && typeof body === "object" && body !== null && "details" in body
        ? (body as { details?: { confirmationId?: unknown } }).details
        : undefined;
    const code =
      body && typeof body === "object" && body !== null && "code" in body
        ? String((body as { code: unknown }).code)
        : "";
    if (
      (res.status === 428 || code === "KERNEL_CONFIRMATION_REQUIRED") &&
      details?.confirmationId &&
      !opts?.confirmationId
    ) {
      return apiFetch<T>(path, init, {
        ...opts,
        confirmationId: String(details.confirmationId),
        idempotencyKey: opts?.idempotencyKey ?? crypto.randomUUID(),
      });
    }
    const err =
      body && typeof body === "object" && body !== null && "error" in body
        ? String((body as { error: unknown }).error)
        : `HTTP ${res.status}`;
    throw new Error(err);
  }
  // Kernel action responses often wrap as { result }.
  if (body && typeof body === "object" && body !== null && "result" in body) {
    return (body as { result: T }).result;
  }
  return body as T;
}

function jobAdapterName(job: TrainingJob): string {
  try {
    const cfg = JSON.parse(job.config_json) as { adapterName?: string };
    return cfg.adapterName ?? job.adapter_id.slice(0, 8);
  } catch {
    return job.adapter_id.slice(0, 8);
  }
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "done") return "default";
  if (status === "running" || status === "pending" || status === "active") return "secondary";
  if (status === "error") return "destructive";
  return "outline";
}

function TrainLoRATab() {
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [backends, setBackends] = useState<TrainerBackend[]>([]);
  const [adapterName, setAdapterName] = useState("studio-lora");
  const [datasetId, setDatasetId] = useState("");
  const [backendId, setBackendId] = useState("peft_qlora");
  const [epochs, setEpochs] = useState("1");
  const [loraRank, setLoraRank] = useState("8");
  const [learningRate, setLearningRate] = useState("0.0002");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? null,
    [jobs, selectedJobId]
  );
  const runningJob = useMemo(
    () => jobs.find((j) => j.status === "running" || j.status === "pending") ?? null,
    [jobs]
  );

  const load = async () => {
    const [jobsRes, datasetsRes, backendsRes] = await Promise.all([
      apiFetch<{ jobs: TrainingJob[] }>("/api/ai/training/jobs").catch(() => ({
        jobs: [] as TrainingJob[],
      })),
      apiFetch<{ datasets: Dataset[] }>("/api/ai/datasets").catch(() => ({
        datasets: [] as Dataset[],
      })),
      apiFetch<{ backends: TrainerBackend[] }>("/api/ai/training/backends").catch(() => ({
        backends: [] as TrainerBackend[],
      })),
    ]);
    setJobs(jobsRes.jobs);
    setDatasets(datasetsRes.datasets);
    setBackends(backendsRes.backends);
    if (!datasetId && datasetsRes.datasets[0]) setDatasetId(datasetsRes.datasets[0].id);
    const preferred =
      backendsRes.backends.find((b) => b.id === "peft_qlora" && b.available) ??
      backendsRes.backends.find((b) => b.available);
    if (preferred && !backendsRes.backends.some((b) => b.id === backendId && b.available)) {
      setBackendId(preferred.id);
    }
  };

  useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    if (!runningJob) return;
    setSelectedJobId((prev) => prev ?? runningJob.id);
    const poll = setInterval(() => {
      apiFetch<TrainingJob>(`/api/ai/training/jobs/${runningJob.id}`)
        .then((job) => setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j))))
        .catch(() => undefined);
    }, 1500);
    return () => clearInterval(poll);
  }, [runningJob?.id]);

  const enqueue = async () => {
    if (!adapterName.trim()) {
      setError("Adapter name required");
      return;
    }
    if (!datasetId) {
      setError("Select a registered dataset (build one under AI Settings or host APIs first)");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ ok?: boolean; jobId?: string; id?: string; job?: TrainingJob }>(
        "/records/TrainingJob/actions/enqueue",
        {
          method: "POST",
          body: JSON.stringify({
            adapter_name: adapterName.trim(),
            dataset_id: datasetId,
            backend_id: backendId,
            epochs: Number(epochs) || 1,
            learning_rate: Number(learningRate) || 0.0002,
            lora_rank: Number(loraRank) || 8,
            description: "Enqueued from Train studio",
          }),
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      const jobId = res.jobId ?? res.id ?? res.job?.id;
      if (jobId) setSelectedJobId(jobId);
      await load();
    } catch (e) {
      // Fallback: some hosts expose confirmation-gated actions differently.
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!selectedJob) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(
        `/records/TrainingJob/${encodeURIComponent(selectedJob.id)}/actions/cancel`,
        { method: "POST", body: JSON.stringify({}) },
        { idempotencyKey: crypto.randomUUID() }
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-4")}>
      <p className="text-sm text-muted-foreground">
        Train LoRA / QLoRA adapters through host AiTrainingManager. Pick a dataset, choose a
        TrainerBackend, enqueue a job, then enable the adapter for llama-server after it finishes.
      </p>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Enqueue failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>New LoRA job</CardTitle>
          <CardDescription>
            Defaults favor a short dry-run backend so Local dogfood works without Unsloth installed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="adapter-name">Adapter name</Label>
              <Input
                id="adapter-name"
                value={adapterName}
                onChange={(e) => setAdapterName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dataset">Dataset</Label>
              <select
                id="dataset"
                className="border-input bg-background h-9 rounded-md border px-2 text-sm"
                value={datasetId}
                onChange={(e) => setDatasetId(e.target.value)}
              >
                <option value="">Select dataset</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.row_count} rows)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="backend">Trainer backend</Label>
              <select
                id="backend"
                className="border-input bg-background h-9 rounded-md border px-2 text-sm"
                value={backendId}
                onChange={(e) => setBackendId(e.target.value)}
              >
                {backends.map((b) => (
                  <option key={b.id} value={b.id} disabled={!b.available}>
                    {b.label}
                    {!b.available ? " (unavailable)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="epochs">Epochs</Label>
                <Input id="epochs" value={epochs} onChange={(e) => setEpochs(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lr">LR</Label>
                <Input
                  id="lr"
                  value={learningRate}
                  onChange={(e) => setLearningRate(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rank">Rank</Label>
                <Input id="rank" value={loraRank} onChange={(e) => setLoraRank(e.target.value)} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !!runningJob} onClick={() => void enqueue()}>
              {runningJob ? "Training in progress…" : "Enqueue job"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>
              Refresh
            </Button>
          </div>
          {datasets.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No datasets yet. Register or build one from AI Settings (Adapters) / host dataset APIs,
              then return here to enqueue.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Jobs</h3>
        {jobs.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No training jobs yet</EmptyTitle>
              <EmptyDescription>Enqueue a LoRA job to see progress and logs here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          jobs.slice(0, 20).map((job) => (
            <button
              key={job.id}
              type="button"
              className={cn(
                "rounded-md border px-3 py-2 text-left text-sm transition-colors",
                selectedJobId === job.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"
              )}
              onClick={() => setSelectedJobId(job.id)}
            >
              <div className="flex items-center gap-2">
                <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                <span className="font-medium">{jobAdapterName(job)}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {Math.round((job.progress || 0) * 100)}%
                </span>
              </div>
            </button>
          ))
        )}
      </section>

      {selectedJob ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">Job detail</CardTitle>
              <CardDescription className="font-mono text-xs">{selectedJob.id}</CardDescription>
            </div>
            {selectedJob.status === "running" ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => void cancel()}
              >
                Cancel
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {selectedJob.error ? (
              <p className="text-sm text-destructive">{selectedJob.error}</p>
            ) : null}
            <pre className="bg-muted/40 max-h-56 overflow-auto rounded-md p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
              {selectedJob.log || "(no logs yet)"}
            </pre>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function AutoresearchTab() {
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [name, setName] = useState("overnight-scratch");
  const [budgetSeconds, setBudgetSeconds] = useState("120");
  const [metricName, setMetricName] = useState("val_loss");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = async () => {
    const res = await apiFetch<{ runs: ResearchRun[] }>("/api/ai/research-runs");
    setRuns(res.runs);
  };

  useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const createRun = async () => {
    if (!name.trim()) {
      setError("Run name required");
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const run = await apiFetch<{ id: string }>(
        "/records/ResearchRun/actions/create",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            budget_seconds: Number(budgetSeconds) || 120,
            metric_name: metricName.trim() || "val_loss",
            metric_direction: "lower",
            notes: "Created from Train studio Autoresearch tab (Phase 1 scaffold)",
          }),
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      setInfo(
        `ResearchRun ${run.id} created. Iteration enqueue through scratch_budget is scaffolded; promote stays human-gated.`
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const startIteration = async (run: ResearchRun) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      // Mark active, then enqueue a short scratch_budget dry-run if a dataset exists.
      await apiFetch(
        `/records/ResearchRun/${encodeURIComponent(run.id)}/actions/update_status`,
        {
          method: "POST",
          body: JSON.stringify({ status: "active" }),
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      const datasets = await apiFetch<{ datasets: Dataset[] }>("/api/ai/datasets");
      const datasetId = datasets.datasets[0]?.id;
      if (!datasetId) {
        setInfo(
          "Run marked active. Add a dataset, then start an iteration to enqueue scratch_budget via host TrainingJob."
        );
        await load();
        return;
      }
      const enq = await apiFetch<{ jobId?: string }>(
        "/records/TrainingJob/actions/enqueue",
        {
          method: "POST",
          body: JSON.stringify({
            adapter_name: `research-${run.name}`.slice(0, 48),
            dataset_id: datasetId,
            backend_id: "scratch_budget",
            budget_seconds: Math.max(30, Number(run.budget_seconds) || 120),
            epochs: 1,
            description: `Autoresearch iteration for ${run.id}`,
          }),
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      if (enq.jobId) {
        await apiFetch(
          `/records/ResearchRun/${encodeURIComponent(run.id)}/actions/update_status`,
          {
            method: "POST",
            body: JSON.stringify({
              status: "active",
              linked_job_ids: [enq.jobId],
            }),
          },
          { idempotencyKey: crypto.randomUUID() }
        );
        setInfo(`Enqueued scratch_budget job ${enq.jobId} for this ResearchRun.`);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-4")}>
      <p className="text-sm text-muted-foreground">
        Autoresearch is a mode inside this studio, not a separate plugin. Create a ResearchRun, run
        fixed-budget scratch train iterations, then keep or discard with a human promote gate.
      </p>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Autoresearch error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {info ? (
        <Alert>
          <AlertTitle>Status</AlertTitle>
          <AlertDescription>{info}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>New ResearchRun</CardTitle>
          <CardDescription>
            Host Workspace SoR (`ai_research_runs`). Program skill + sandbox allowlist deepen in a
            later slice.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-1">
              <Label htmlFor="run-name">Name</Label>
              <Input id="run-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="budget">Budget (seconds)</Label>
              <Input
                id="budget"
                value={budgetSeconds}
                onChange={(e) => setBudgetSeconds(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="metric">Metric</Label>
              <Input
                id="metric"
                value={metricName}
                onChange={(e) => setMetricName(e.target.value)}
              />
            </div>
          </div>
          <Button type="button" disabled={busy} onClick={() => void createRun()}>
            Create ResearchRun
          </Button>
        </CardContent>
      </Card>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Runs</h3>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
            Refresh
          </Button>
        </div>
        {runs.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No research runs yet</EmptyTitle>
              <EmptyDescription>
                Create a ResearchRun to scaffold overnight novel-model loops.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          runs.map((run) => (
            <Card key={run.id}>
              <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
                <div className="flex flex-col gap-1">
                  <CardTitle className="text-base">{run.name}</CardTitle>
                  <CardDescription className="font-mono text-xs">{run.id}</CardDescription>
                </div>
                <Badge variant={statusVariant(run.status)}>{run.status}</Badge>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p className="text-xs text-muted-foreground">
                  budget {run.budget_seconds}s · metric {run.metric_name} ({run.metric_direction}
                  {run.best_metric != null ? ` · best ${run.best_metric}` : ""})
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void startIteration(run)}
                  >
                    Start iteration (scratch_budget)
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}

function TrainStudioPage(): ReactNode {
  return (
    <div className={cn("mx-auto flex w-full max-w-3xl flex-col gap-6 p-6")}>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Train studio</h1>
        <p className="text-sm text-muted-foreground">
          One Directory Plugins studio for adapters and Autoresearch. Host APIs stay in Bridge core;
          this pack owns the chrome.
        </p>
      </div>
      <Separator />
      <Tabs defaultValue="lora">
        <TabsList>
          <TabsTrigger value="lora">Adapters / LoRA</TabsTrigger>
          <TabsTrigger value="autoresearch">Autoresearch</TabsTrigger>
        </TabsList>
        <TabsContent value="lora" className="mt-4">
          <TrainLoRATab />
        </TabsContent>
        <TabsContent value="autoresearch" className="mt-4">
          <AutoresearchTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export const registerWeb: GodModeWebPluginRegister = (_api: GodModeWebPluginApi) => {
  _api.pageKinds.register([{ kind: "train-studio", component: TrainStudioPage }]);
};

export default registerWeb;

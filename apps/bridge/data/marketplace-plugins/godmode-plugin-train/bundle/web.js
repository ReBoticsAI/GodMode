// apps/bridge/data/marketplace-plugins/godmode-plugin-train/src/web.tsx
import { useEffect, useMemo, useState } from "react";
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
  cn
} from "@godmode/web-host";
import { jsx, jsxs } from "react/jsx-runtime";
async function apiFetch(path, init, opts) {
  const headers = {
    Accept: "application/json",
    ...init?.body ? { "Content-Type": "application/json" } : {},
    ...init?.headers ?? {}
  };
  if (opts?.confirmationId) headers["X-Kernel-Confirmation"] = opts.confirmationId;
  if (opts?.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const res = await fetch(path.startsWith("/api/") ? path : `/api${path}`, {
    credentials: "include",
    ...init,
    headers
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const details = body && typeof body === "object" && body !== null && "details" in body ? body.details : void 0;
    const code = body && typeof body === "object" && body !== null && "code" in body ? String(body.code) : "";
    if ((res.status === 428 || code === "KERNEL_CONFIRMATION_REQUIRED") && details?.confirmationId && !opts?.confirmationId) {
      return apiFetch(path, init, {
        ...opts,
        confirmationId: String(details.confirmationId),
        idempotencyKey: opts?.idempotencyKey ?? crypto.randomUUID()
      });
    }
    const err = body && typeof body === "object" && body !== null && "error" in body ? String(body.error) : `HTTP ${res.status}`;
    throw new Error(err);
  }
  if (body && typeof body === "object" && body !== null && "result" in body) {
    return body.result;
  }
  return body;
}
function jobAdapterName(job) {
  try {
    const cfg = JSON.parse(job.config_json);
    return cfg.adapterName ?? job.adapter_id.slice(0, 8);
  } catch {
    return job.adapter_id.slice(0, 8);
  }
}
function statusVariant(status) {
  if (status === "done") return "default";
  if (status === "running" || status === "pending" || status === "active") return "secondary";
  if (status === "error") return "destructive";
  return "outline";
}
function TrainLoRATab() {
  const [jobs, setJobs] = useState([]);
  const [datasets, setDatasets] = useState([]);
  const [backends, setBackends] = useState([]);
  const [adapterName, setAdapterName] = useState("studio-lora");
  const [datasetId, setDatasetId] = useState("");
  const [backendId, setBackendId] = useState("peft_qlora");
  const [epochs, setEpochs] = useState("1");
  const [loraRank, setLoraRank] = useState("8");
  const [learningRate, setLearningRate] = useState("0.0002");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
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
      apiFetch("/api/ai/training/jobs").catch(() => ({
        jobs: []
      })),
      apiFetch("/api/ai/datasets").catch(() => ({
        datasets: []
      })),
      apiFetch("/api/ai/training/backends").catch(() => ({
        backends: []
      }))
    ]);
    setJobs(jobsRes.jobs);
    setDatasets(datasetsRes.datasets);
    setBackends(backendsRes.backends);
    if (!datasetId && datasetsRes.datasets[0]) setDatasetId(datasetsRes.datasets[0].id);
    const preferred = backendsRes.backends.find((b) => b.id === "peft_qlora" && b.available) ?? backendsRes.backends.find((b) => b.available);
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
      apiFetch(`/api/ai/training/jobs/${runningJob.id}`).then((job) => setJobs((prev) => prev.map((j) => j.id === job.id ? job : j))).catch(() => void 0);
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
      const res = await apiFetch(
        "/records/TrainingJob/actions/enqueue",
        {
          method: "POST",
          body: JSON.stringify({
            adapter_name: adapterName.trim(),
            dataset_id: datasetId,
            backend_id: backendId,
            epochs: Number(epochs) || 1,
            learning_rate: Number(learningRate) || 2e-4,
            lora_rank: Number(loraRank) || 8,
            description: "Enqueued from Train studio"
          })
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      const jobId = res.jobId ?? res.id ?? res.job?.id;
      if (jobId) setSelectedJobId(jobId);
      await load();
    } catch (e) {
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
  return /* @__PURE__ */ jsxs("div", { className: cn("flex flex-col gap-4"), children: [
    /* @__PURE__ */ jsx("p", { className: "text-sm text-muted-foreground", children: "Train LoRA / QLoRA adapters through host AiTrainingManager. Pick a dataset, choose a TrainerBackend, enqueue a job, then enable the adapter for llama-server after it finishes." }),
    error ? /* @__PURE__ */ jsxs(Alert, { variant: "destructive", children: [
      /* @__PURE__ */ jsx(AlertTitle, { children: "Enqueue failed" }),
      /* @__PURE__ */ jsx(AlertDescription, { children: error })
    ] }) : null,
    /* @__PURE__ */ jsxs(Card, { children: [
      /* @__PURE__ */ jsxs(CardHeader, { children: [
        /* @__PURE__ */ jsx(CardTitle, { children: "New LoRA job" }),
        /* @__PURE__ */ jsx(CardDescription, { children: "Defaults favor a short dry-run backend so Local dogfood works without Unsloth installed." })
      ] }),
      /* @__PURE__ */ jsxs(CardContent, { className: "flex flex-col gap-3", children: [
        /* @__PURE__ */ jsxs("div", { className: "grid gap-2 sm:grid-cols-2", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "adapter-name", children: "Adapter name" }),
            /* @__PURE__ */ jsx(
              Input,
              {
                id: "adapter-name",
                value: adapterName,
                onChange: (e) => setAdapterName(e.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "dataset", children: "Dataset" }),
            /* @__PURE__ */ jsxs(
              "select",
              {
                id: "dataset",
                className: "border-input bg-background h-9 rounded-md border px-2 text-sm",
                value: datasetId,
                onChange: (e) => setDatasetId(e.target.value),
                children: [
                  /* @__PURE__ */ jsx("option", { value: "", children: "Select dataset" }),
                  datasets.map((d) => /* @__PURE__ */ jsxs("option", { value: d.id, children: [
                    d.name,
                    " (",
                    d.row_count,
                    " rows)"
                  ] }, d.id))
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "backend", children: "Trainer backend" }),
            /* @__PURE__ */ jsx(
              "select",
              {
                id: "backend",
                className: "border-input bg-background h-9 rounded-md border px-2 text-sm",
                value: backendId,
                onChange: (e) => setBackendId(e.target.value),
                children: backends.map((b) => /* @__PURE__ */ jsxs("option", { value: b.id, disabled: !b.available, children: [
                  b.label,
                  !b.available ? " (unavailable)" : ""
                ] }, b.id))
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-3 gap-2", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
              /* @__PURE__ */ jsx(Label, { htmlFor: "epochs", children: "Epochs" }),
              /* @__PURE__ */ jsx(Input, { id: "epochs", value: epochs, onChange: (e) => setEpochs(e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
              /* @__PURE__ */ jsx(Label, { htmlFor: "lr", children: "LR" }),
              /* @__PURE__ */ jsx(
                Input,
                {
                  id: "lr",
                  value: learningRate,
                  onChange: (e) => setLearningRate(e.target.value)
                }
              )
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
              /* @__PURE__ */ jsx(Label, { htmlFor: "rank", children: "Rank" }),
              /* @__PURE__ */ jsx(Input, { id: "rank", value: loraRank, onChange: (e) => setLoraRank(e.target.value) })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap gap-2", children: [
          /* @__PURE__ */ jsx(Button, { type: "button", disabled: busy || !!runningJob, onClick: () => void enqueue(), children: runningJob ? "Training in progress\u2026" : "Enqueue job" }),
          /* @__PURE__ */ jsx(Button, { type: "button", variant: "outline", disabled: busy, onClick: () => void load(), children: "Refresh" })
        ] }),
        datasets.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-xs text-muted-foreground", children: "No datasets yet. Register or build one from AI Settings (Adapters) / host dataset APIs, then return here to enqueue." }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs("section", { className: "flex flex-col gap-2", children: [
      /* @__PURE__ */ jsx("h3", { className: "text-sm font-medium", children: "Jobs" }),
      jobs.length === 0 ? /* @__PURE__ */ jsx(Empty, { children: /* @__PURE__ */ jsxs(EmptyHeader, { children: [
        /* @__PURE__ */ jsx(EmptyTitle, { children: "No training jobs yet" }),
        /* @__PURE__ */ jsx(EmptyDescription, { children: "Enqueue a LoRA job to see progress and logs here." })
      ] }) }) : jobs.slice(0, 20).map((job) => /* @__PURE__ */ jsx(
        "button",
        {
          type: "button",
          className: cn(
            "rounded-md border px-3 py-2 text-left text-sm transition-colors",
            selectedJobId === job.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"
          ),
          onClick: () => setSelectedJobId(job.id),
          children: /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx(Badge, { variant: statusVariant(job.status), children: job.status }),
            /* @__PURE__ */ jsx("span", { className: "font-medium", children: jobAdapterName(job) }),
            /* @__PURE__ */ jsxs("span", { className: "ml-auto text-xs text-muted-foreground", children: [
              Math.round((job.progress || 0) * 100),
              "%"
            ] })
          ] })
        },
        job.id
      ))
    ] }),
    selectedJob ? /* @__PURE__ */ jsxs(Card, { children: [
      /* @__PURE__ */ jsxs(CardHeader, { className: "flex-row items-center justify-between gap-2 space-y-0", children: [
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx(CardTitle, { className: "text-base", children: "Job detail" }),
          /* @__PURE__ */ jsx(CardDescription, { className: "font-mono text-xs", children: selectedJob.id })
        ] }),
        selectedJob.status === "running" ? /* @__PURE__ */ jsx(
          Button,
          {
            type: "button",
            size: "sm",
            variant: "destructive",
            disabled: busy,
            onClick: () => void cancel(),
            children: "Cancel"
          }
        ) : null
      ] }),
      /* @__PURE__ */ jsxs(CardContent, { className: "flex flex-col gap-2", children: [
        selectedJob.error ? /* @__PURE__ */ jsx("p", { className: "text-sm text-destructive", children: selectedJob.error }) : null,
        /* @__PURE__ */ jsx("pre", { className: "bg-muted/40 max-h-56 overflow-auto rounded-md p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap", children: selectedJob.log || "(no logs yet)" })
      ] })
    ] }) : null
  ] });
}
function AutoresearchTab() {
  const [runs, setRuns] = useState([]);
  const [name, setName] = useState("overnight-scratch");
  const [budgetSeconds, setBudgetSeconds] = useState("120");
  const [metricName, setMetricName] = useState("val_loss");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const load = async () => {
    const res = await apiFetch("/api/ai/research-runs");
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
      const run = await apiFetch(
        "/records/ResearchRun/actions/create",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            budget_seconds: Number(budgetSeconds) || 120,
            metric_name: metricName.trim() || "val_loss",
            metric_direction: "lower",
            notes: "Created from Train studio Autoresearch tab (Phase 1 scaffold)"
          })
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
  const startIteration = async (run) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await apiFetch(
        `/records/ResearchRun/${encodeURIComponent(run.id)}/actions/update_status`,
        {
          method: "POST",
          body: JSON.stringify({ status: "active" })
        },
        { idempotencyKey: crypto.randomUUID() }
      );
      const datasets = await apiFetch("/api/ai/datasets");
      const datasetId = datasets.datasets[0]?.id;
      if (!datasetId) {
        setInfo(
          "Run marked active. Add a dataset, then start an iteration to enqueue scratch_budget via host TrainingJob."
        );
        await load();
        return;
      }
      const enq = await apiFetch(
        "/records/TrainingJob/actions/enqueue",
        {
          method: "POST",
          body: JSON.stringify({
            adapter_name: `research-${run.name}`.slice(0, 48),
            dataset_id: datasetId,
            backend_id: "scratch_budget",
            budget_seconds: Math.max(30, Number(run.budget_seconds) || 120),
            epochs: 1,
            description: `Autoresearch iteration for ${run.id}`
          })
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
              linked_job_ids: [enq.jobId]
            })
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
  return /* @__PURE__ */ jsxs("div", { className: cn("flex flex-col gap-4"), children: [
    /* @__PURE__ */ jsx("p", { className: "text-sm text-muted-foreground", children: "Autoresearch is a mode inside this studio, not a separate plugin. Create a ResearchRun, run fixed-budget scratch train iterations, then keep or discard with a human promote gate." }),
    error ? /* @__PURE__ */ jsxs(Alert, { variant: "destructive", children: [
      /* @__PURE__ */ jsx(AlertTitle, { children: "Autoresearch error" }),
      /* @__PURE__ */ jsx(AlertDescription, { children: error })
    ] }) : null,
    info ? /* @__PURE__ */ jsxs(Alert, { children: [
      /* @__PURE__ */ jsx(AlertTitle, { children: "Status" }),
      /* @__PURE__ */ jsx(AlertDescription, { children: info })
    ] }) : null,
    /* @__PURE__ */ jsxs(Card, { children: [
      /* @__PURE__ */ jsxs(CardHeader, { children: [
        /* @__PURE__ */ jsx(CardTitle, { children: "New ResearchRun" }),
        /* @__PURE__ */ jsx(CardDescription, { children: "Host Workspace SoR (`ai_research_runs`). Program skill + sandbox allowlist deepen in a later slice." })
      ] }),
      /* @__PURE__ */ jsxs(CardContent, { className: "flex flex-col gap-3", children: [
        /* @__PURE__ */ jsxs("div", { className: "grid gap-2 sm:grid-cols-3", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5 sm:col-span-1", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "run-name", children: "Name" }),
            /* @__PURE__ */ jsx(Input, { id: "run-name", value: name, onChange: (e) => setName(e.target.value) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "budget", children: "Budget (seconds)" }),
            /* @__PURE__ */ jsx(
              Input,
              {
                id: "budget",
                value: budgetSeconds,
                onChange: (e) => setBudgetSeconds(e.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1.5", children: [
            /* @__PURE__ */ jsx(Label, { htmlFor: "metric", children: "Metric" }),
            /* @__PURE__ */ jsx(
              Input,
              {
                id: "metric",
                value: metricName,
                onChange: (e) => setMetricName(e.target.value)
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ jsx(Button, { type: "button", disabled: busy, onClick: () => void createRun(), children: "Create ResearchRun" })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("section", { className: "flex flex-col gap-2", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2", children: [
        /* @__PURE__ */ jsx("h3", { className: "text-sm font-medium", children: "Runs" }),
        /* @__PURE__ */ jsx(Button, { type: "button", size: "sm", variant: "outline", disabled: busy, onClick: () => void load(), children: "Refresh" })
      ] }),
      runs.length === 0 ? /* @__PURE__ */ jsx(Empty, { children: /* @__PURE__ */ jsxs(EmptyHeader, { children: [
        /* @__PURE__ */ jsx(EmptyTitle, { children: "No research runs yet" }),
        /* @__PURE__ */ jsx(EmptyDescription, { children: "Create a ResearchRun to scaffold overnight novel-model loops." })
      ] }) }) : runs.map((run) => /* @__PURE__ */ jsxs(Card, { children: [
        /* @__PURE__ */ jsxs(CardHeader, { className: "flex-row items-start justify-between gap-2 space-y-0", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1", children: [
            /* @__PURE__ */ jsx(CardTitle, { className: "text-base", children: run.name }),
            /* @__PURE__ */ jsx(CardDescription, { className: "font-mono text-xs", children: run.id })
          ] }),
          /* @__PURE__ */ jsx(Badge, { variant: statusVariant(run.status), children: run.status })
        ] }),
        /* @__PURE__ */ jsxs(CardContent, { className: "flex flex-col gap-2", children: [
          /* @__PURE__ */ jsxs("p", { className: "text-xs text-muted-foreground", children: [
            "budget ",
            run.budget_seconds,
            "s \xB7 metric ",
            run.metric_name,
            " (",
            run.metric_direction,
            run.best_metric != null ? ` \xB7 best ${run.best_metric}` : "",
            ")"
          ] }),
          /* @__PURE__ */ jsx("div", { className: "flex flex-wrap gap-2", children: /* @__PURE__ */ jsx(
            Button,
            {
              type: "button",
              size: "sm",
              disabled: busy,
              onClick: () => void startIteration(run),
              children: "Start iteration (scratch_budget)"
            }
          ) })
        ] })
      ] }, run.id))
    ] })
  ] });
}
function TrainStudioPage() {
  return /* @__PURE__ */ jsxs("div", { className: cn("mx-auto flex w-full max-w-3xl flex-col gap-6 p-6"), children: [
    /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-1", children: [
      /* @__PURE__ */ jsx("h1", { className: "text-2xl font-semibold tracking-tight", children: "Train studio" }),
      /* @__PURE__ */ jsx("p", { className: "text-sm text-muted-foreground", children: "One Directory Plugins studio for adapters and Autoresearch. Host APIs stay in Bridge core; this pack owns the chrome." })
    ] }),
    /* @__PURE__ */ jsx(Separator, {}),
    /* @__PURE__ */ jsxs(Tabs, { defaultValue: "lora", children: [
      /* @__PURE__ */ jsxs(TabsList, { children: [
        /* @__PURE__ */ jsx(TabsTrigger, { value: "lora", children: "Adapters / LoRA" }),
        /* @__PURE__ */ jsx(TabsTrigger, { value: "autoresearch", children: "Autoresearch" })
      ] }),
      /* @__PURE__ */ jsx(TabsContent, { value: "lora", className: "mt-4", children: /* @__PURE__ */ jsx(TrainLoRATab, {}) }),
      /* @__PURE__ */ jsx(TabsContent, { value: "autoresearch", className: "mt-4", children: /* @__PURE__ */ jsx(AutoresearchTab, {}) })
    ] })
  ] });
}
var registerWeb = (_api) => {
  _api.pageKinds.register([{ kind: "train-studio", component: TrainStudioPage }]);
};
var web_default = registerWeb;
export {
  web_default as default,
  registerWeb
};

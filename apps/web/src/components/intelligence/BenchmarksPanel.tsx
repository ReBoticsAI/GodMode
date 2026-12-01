import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  CheckCircle2Icon,
  CircleDashedIcon,
  FlaskConicalIcon,
  Loader2Icon,
  MessageSquareIcon,
  PlayIcon,
  Settings2Icon,
  TrophyIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchAdminAutoRouterBench,
  fetchAdminBenchPreflight,
  fetchUserAutoRouterBench,
  runAdminAutoRouterBench,
  runUserAutoRouterBench,
  runAdminModelAcceptProbe,
  runUserModelAcceptProbe,
  saveAdminBenchFreeSelection,
  saveUserBenchFreeSelection,
  type AdminAutoRouterBenchSnapshot,
  type AdminBenchAutoSummary,
  type AdminBenchEvent,
  type AdminBenchRosterRow,
  type AdminBenchSkillScore,
} from "@/api";
import { useTenant } from "@/lib/tenant-context";
import { useIntelligence } from "@/lib/intelligence-context";
import { displayNameForAgent } from "@/lib/focus-chrome";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const FOCUS_ALL = "__all__";

const DEFAULT_SUITES = [
  {
    id: "dogfood-trivial-faq",
    label: "Trivial FAQ",
    skillId: "trivial.faq",
  },
  {
    id: "dogfood-browser-light",
    label: "Browser light",
    skillId: "browser.light",
  },
  {
    id: "dogfood-coding-read",
    label: "Coding read",
    skillId: "coding.read",
  },
  {
    id: "dogfood-vault-secure",
    label: "Vault secure",
    skillId: "vault.secure",
  },
  {
    id: "dogfood-source-edit",
    label: "The Source Code Edit",
    skillId: "coding.edit",
  },
  {
    id: "dogfood-plugin-scaffold",
    label: "The Plugin Scaffold",
    skillId: "plugin.scaffold",
  },
] as const;

const ARTIFACT_SUITE_IDS = new Set<string>([
  "dogfood-source-edit",
  "dogfood-plugin-scaffold",
]);

const SKILL_LABELS: Record<string, string> = {
  "trivial.faq": "FAQ",
  "browser.light": "Browser",
  "coding.read": "Coding",
  "vault.secure": "Vault",
  "coding.edit": "Source edit",
  "plugin.scaffold": "Plugin scaffold",
};

type RunSlotStatus = "queued" | "running" | "ok" | "fail";

type RunSlot = {
  rosterId: string;
  provider: string;
  model: string;
  status: RunSlotStatus;
  score?: number;
  latencyMs?: number;
  cause?: string;
  chatId?: string;
  gates?: Record<string, boolean | string | number>;
  evidence?: string;
  passed?: number;
  trialTotal?: number;
};

type EvidenceDetail = {
  title: string;
  rosterId: string;
  provider: string;
  model: string;
  skillId?: string;
  score?: number;
  ok?: boolean;
  latencyMs?: number;
  chatId?: string;
  gates?: Record<string, boolean | string | number>;
  evidence?: string;
  cause?: string;
};

type RankRow = {
  rank: number;
  rosterId: string;
  provider: string;
  model: string;
  score: number;
  ok: boolean;
  latencyMs?: number;
  chatId?: string;
  skillId: string;
  cell: AdminBenchSkillScore;
};

function shortModel(model: string): string {
  return model.split("/").pop() ?? model;
}

function scoreTone(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) {
    return "bg-muted text-muted-foreground";
  }
  if (score >= 0.85) return "bg-primary text-primary-foreground";
  if (score >= 0.6) return "bg-primary/70 text-primary-foreground";
  if (score >= 0.35) return "bg-muted-foreground/40 text-foreground";
  if (score > 0) return "bg-muted-foreground/25 text-foreground";
  return "bg-destructive/80 text-destructive-foreground";
}

function scoreBarWidth(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return "0%";
  return `${Math.round(Math.min(1, Math.max(0, score)) * 100)}%`;
}

function SlotIcon({ status }: { status: RunSlotStatus }) {
  if (status === "running") {
    return <Loader2Icon className="size-3.5 animate-spin text-primary" />;
  }
  if (status === "ok") {
    return <CheckCircle2Icon className="size-3.5 text-primary" />;
  }
  if (status === "fail") {
    return <XCircleIcon className="size-3.5 text-destructive" />;
  }
  return <CircleDashedIcon className="size-3.5 text-muted-foreground" />;
}

function gateEntries(
  gates?: Record<string, boolean | string | number>
): Array<{ key: string; value: boolean | string | number }> {
  if (!gates) return [];
  return Object.entries(gates)
    .filter(([k]) => k !== "error" && k !== "chatId" && k !== "skillId")
    .map(([key, value]) => ({ key, value }));
}

function GateChips({
  gates,
}: {
  gates?: Record<string, boolean | string | number>;
}) {
  const entries = gateEntries(gates);
  if (entries.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map(({ key, value }) => {
        const pass = value === true;
        const fail = value === false;
        return (
          <Badge
            key={key}
            variant={pass ? "default" : fail ? "destructive" : "secondary"}
            className="font-mono text-[9px]"
          >
            {key}
            {typeof value === "boolean"
              ? pass
                ? " ✓"
                : " ✗"
              : `=${String(value)}`}
          </Badge>
        );
      })}
    </div>
  );
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1]! + sorted[mid]!) / 2
    : sorted[mid]!;
}

const skillAvgChartConfig = {
  avg: { label: "Avg score", color: "var(--chart-1)" },
} satisfies ChartConfig;

const outcomeChartConfig = {
  ok: { label: "Passed", color: "var(--chart-1)" },
  fail: { label: "Failed", color: "var(--chart-3)" },
} satisfies ChartConfig;

const latencyChartConfig = {
  latencySec: { label: "Latency (s)", color: "var(--chart-2)" },
} satisfies ChartConfig;

const scoreChartConfig = {
  score: { label: "Score", color: "var(--chart-1)" },
} satisfies ChartConfig;

type BenchPlane = "platform" | "user";

/**
 * Profile → Benchmarks follows the active agent: Intelligence keeps core
 * missions; specialized agents dogfood only their owned bench workflows.
 * Platform plane is Admin-only; User plane uses Vault keys.
 */
export function BenchmarksPanel({ agentId }: { agentId?: string } = {}) {
  const { user } = useTenant();
  const { openPanel, activeAgentId } = useIntelligence();
  const isAdmin = Boolean(user?.isAdmin);
  const signedIn = Boolean(user?.id);
  const benchAgentId = agentId?.trim() || activeAgentId?.trim() || "intelligence";
  const isIntelligenceAgent = benchAgentId === "intelligence";
  const isCliBenchAgent = benchAgentId.startsWith("cli-");
  const agentLabel = displayNameForAgent(benchAgentId);
  const [plane, setPlane] = useState<BenchPlane>(() =>
    isAdmin ? "platform" : "user"
  );
  const [loading, setLoading] = useState(true);
  const [bench, setBench] = useState<AdminAutoRouterBenchSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [acceptProbing, setAcceptProbing] = useState(false);
  const [activeSuiteId, setActiveSuiteId] = useState<string | null>(null);
  const [slots, setSlots] = useState<RunSlot[]>([]);
  const [liveScores, setLiveScores] = useState<AdminBenchSkillScore[]>([]);
  const [liveEvents, setLiveEvents] = useState<AdminBenchEvent[]>([]);
  const [evidence, setEvidence] = useState<EvidenceDetail | null>(null);
  const [mainTab, setMainTab] = useState("overview");
  const [experiment, setExperiment] = useState<
    "fresh" | "harness" | "scaffold"
  >("fresh");
  const [autoSummaries, setAutoSummaries] = useState<
    Record<string, AdminBenchAutoSummary>
  >({});
  const [catalogFree, setCatalogFree] = useState<AdminBenchRosterRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [savingSelection, setSavingSelection] = useState(false);
  /** Empty / FOCUS_ALL = free baseline. Otherwise pin one suite-fit seat. */
  const [focusRosterId, setFocusRosterId] = useState<string>(FOCUS_ALL);
  const [trials, setTrials] = useState(5);

  const effectivePlane: BenchPlane = isAdmin ? plane : "user";

  const applyCatalogFromSnap = useCallback(
    (snap: AdminAutoRouterBenchSnapshot) => {
      const catalog = snap.catalogFree ?? snap.availableFree ?? [];
      setCatalogFree(catalog);
      const saved = snap.selectedRosterIds ?? [];
      const savedInPool =
        saved.length > 0
          ? saved.filter((id) => catalog.some((r) => r.id === id))
          : [];
      setSelectedIds(
        savedInPool.length > 0 ? savedInPool : catalog.map((r) => r.id)
      );
      setBench((prev) =>
        prev
          ? {
              ...prev,
              availableFree: snap.availableFree ?? prev.availableFree,
              catalogFree: snap.catalogFree ?? prev.catalogFree,
              selectedRosterIds: snap.selectedRosterIds ?? prev.selectedRosterIds,
              freeProviders: snap.freeProviders ?? prev.freeProviders,
            }
          : snap
      );
    },
    []
  );

  const reload = useCallback(() => {
    if (!signedIn) {
      setLoading(false);
      setBench(null);
      setLiveScores([]);
      setLiveEvents([]);
      setCatalogFree([]);
      setSelectedIds([]);
      return;
    }
    setLoading(true);
    setBench(null);
    setLiveScores([]);
    setLiveEvents([]);
    setAutoSummaries({});
    const fetchSnap =
      effectivePlane === "platform"
        ? fetchAdminAutoRouterBench({ agentId: benchAgentId })
        : fetchUserAutoRouterBench({ agentId: benchAgentId });
    void fetchSnap
      .then((snap) => {
        setBench(snap);
        setLiveScores(snap.skillScores ?? []);
        setLiveEvents(snap.events ?? []);
        setAutoSummaries(snap.autoSummary ?? {});
        const catalog = snap.catalogFree ?? snap.availableFree ?? [];
        setCatalogFree(catalog);
        const saved = snap.selectedRosterIds ?? [];
        const savedInPool =
          saved.length > 0
            ? saved.filter((id) => catalog.some((r) => r.id === id))
            : [];
        setSelectedIds(
          savedInPool.length > 0 ? savedInPool : catalog.map((r) => r.id)
        );
      })
      .catch((err: unknown) =>
        toast.error(
          err instanceof Error ? err.message : "Could not load benchmarks"
        )
      )
      .finally(() => setLoading(false));
  }, [signedIn, effectivePlane, benchAgentId]);

  useEffect(() => {
    setSlots([]);
    setEvidence(null);
    setActiveSuiteId(null);
    reload();
  }, [reload]);

  const runAcceptProbe = useCallback(async () => {
    if (!signedIn || acceptProbing || busy) return;
    if (effectivePlane === "platform" && !isAdmin) {
      toast.error("Admin required for GodMode Inference accept probe");
      return;
    }
    setAcceptProbing(true);
    try {
      const res =
        effectivePlane === "platform"
          ? await runAdminModelAcceptProbe()
          : await runUserModelAcceptProbe();
      const { accept } = res;
      toast.success(
        `Accept probe: ${accept.okCount} ok, ${accept.failCount} fail (free models)`
      );
      reload();
      setMainTab("log");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Accept probe failed"
      );
    } finally {
      setAcceptProbing(false);
    }
  }, [
    signedIn,
    acceptProbing,
    busy,
    effectivePlane,
    isAdmin,
    reload,
  ]);

  const runPreflight = useCallback(async () => {
    if (!signedIn || !isAdmin || busy) return;
    try {
      const result = await fetchAdminBenchPreflight();
      const failed = result.checks.filter((c) => !c.ok);
      if (failed.length === 0) {
        const seat = result.recommendedThirdSeat;
        toast.success("Bench preflight passed", {
          description: seat
            ? `Third seat: ${seat.provider}/${seat.modelId} (${seat.remaining == null ? "unmetered" : `${seat.remaining} left`})`
            : undefined,
        });
      } else {
        toast.error("Bench preflight failed", {
          description: failed.map((c) => c.name).join(", "),
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preflight failed");
    }
  }, [signedIn, isAdmin, busy]);

  const snapMatchesAgent =
    !bench?.agentId || bench.agentId === benchAgentId;

  const suites = useMemo(() => {
    if (!snapMatchesAgent) return [];
    const fromApi = (bench?.suites ?? []).filter((s) => s.mode !== "health");
    if (fromApi.length > 0) {
      return fromApi.map((s) => ({
        id: s.id,
        label: s.label.replace(/\s*\(Intelligence\)\s*$/i, ""),
        skillId: s.skillId ?? null,
        toolSet: s.toolSet ?? null,
      }));
    }
    if (!isIntelligenceAgent) return [];
    return DEFAULT_SUITES.map((s) => ({ ...s, toolSet: null as string | null }));
  }, [bench?.suites, isIntelligenceAgent, snapMatchesAgent]);

  const focusSuiteToolSet = useMemo(() => {
    const id = activeSuiteId ?? suites[0]?.id ?? null;
    if (!id) return null;
    return suites.find((s) => s.id === id)?.toolSet ?? null;
  }, [activeSuiteId, suites]);

  const focusSuiteId = activeSuiteId ?? suites[0]?.id ?? null;

  /** Refresh Models pool for the focused suite's toolSet (suite-fit). */
  useEffect(() => {
    if (!signedIn || !snapMatchesAgent || !focusSuiteId) return;
    let cancelled = false;
    const opts = {
      agentId: benchAgentId,
      suiteId: focusSuiteId,
      toolSet: focusSuiteToolSet,
    };
    const fetchSnap =
      effectivePlane === "platform"
        ? fetchAdminAutoRouterBench(opts)
        : fetchUserAutoRouterBench(opts);
    void fetchSnap
      .then((snap) => {
        if (cancelled) return;
        applyCatalogFromSnap(snap);
      })
      .catch(() => {
        /* keep prior catalog on soft refresh failure */
      });
    return () => {
      cancelled = true;
    };
  }, [
    signedIn,
    snapMatchesAgent,
    focusSuiteId,
    focusSuiteToolSet,
    benchAgentId,
    effectivePlane,
    applyCatalogFromSnap,
  ]);

  const skillIds = useMemo(() => {
    if (!snapMatchesAgent) return [];
    if (bench?.skillIds && bench.skillIds.length > 0) return bench.skillIds;
    if (!isIntelligenceAgent) return [];
    return DEFAULT_SUITES.map((s) => s.skillId);
  }, [bench?.skillIds, isIntelligenceAgent, snapMatchesAgent]);

  const freeRoster = useMemo(() => {
    if (bench?.availableFree && bench.availableFree.length > 0) {
      return bench.availableFree;
    }
    if (catalogFree.length > 0) {
      const set = new Set(selectedIds);
      const filtered = catalogFree.filter((r) => set.has(r.id));
      return filtered.length > 0 ? filtered : catalogFree;
    }
    return (bench?.roster ?? []).filter(
      (r) =>
        (r.costPer1kIn == null || r.costPer1kIn === 0) &&
        (r.costPer1kOut == null || r.costPer1kOut === 0)
    );
  }, [bench?.availableFree, bench?.roster, catalogFree, selectedIds]);

  const focusOptions = useMemo(() => {
    const byId = new Map<string, AdminBenchRosterRow>();
    for (const r of catalogFree) byId.set(r.id, r);
    for (const r of freeRoster) byId.set(r.id, r);
    return [...byId.values()].sort((a, b) => {
      const pa = a.provider.localeCompare(b.provider);
      if (pa !== 0) return pa;
      return a.model.localeCompare(b.model);
    });
  }, [catalogFree, freeRoster]);

  const focusEntry = useMemo(() => {
    if (!focusRosterId || focusRosterId === FOCUS_ALL) return null;
    return (
      focusOptions.find((r) => r.id === focusRosterId) ??
      freeRoster.find((r) => r.id === focusRosterId) ??
      null
    );
  }, [focusOptions, focusRosterId, freeRoster]);

  const rosterCols = useMemo(() => {
    const fromScores = new Map<
      string,
      { id: string; provider: string; model: string }
    >();
    for (const row of liveScores) {
      fromScores.set(row.rosterId, {
        id: row.rosterId,
        provider: row.provider,
        model: row.model,
      });
    }
    for (const r of freeRoster) {
      if (!fromScores.has(r.id)) {
        fromScores.set(r.id, {
          id: r.id,
          provider: r.provider,
          model: r.model,
        });
      }
    }
    return [...fromScores.values()].slice(0, 100);
  }, [freeRoster, liveScores]);

  const providersInCatalog = useMemo(() => {
    const by = new Map<string, AdminBenchRosterRow[]>();
    for (const row of catalogFree) {
      const list = by.get(row.provider) ?? [];
      list.push(row);
      by.set(row.provider, list);
    }
    return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalogFree]);

  const openPicker = () => {
    setDraftIds(
      selectedIds.length > 0
        ? [...selectedIds]
        : catalogFree.map((r) => r.id)
    );
    setPickerOpen(true);
  };

  const toggleDraftId = (id: string, on: boolean) => {
    setDraftIds((prev) =>
      on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)
    );
  };

  const toggleProvider = (provider: string, on: boolean) => {
    const ids = catalogFree
      .filter((r) => r.provider === provider)
      .map((r) => r.id);
    setDraftIds((prev) => {
      if (on) return [...new Set([...prev, ...ids])];
      const drop = new Set(ids);
      return prev.filter((id) => !drop.has(id));
    });
  };

  const saveSelection = async () => {
    setSavingSelection(true);
    try {
      const selOpts = { toolSet: focusSuiteToolSet };
      const res =
        effectivePlane === "platform"
          ? await saveAdminBenchFreeSelection(draftIds, selOpts)
          : await saveUserBenchFreeSelection(draftIds, selOpts);
      setCatalogFree(res.catalogFree ?? catalogFree);
      setSelectedIds(
        res.selection.rosterIds.length > 0
          ? res.selection.rosterIds.filter((id) =>
              (res.catalogFree ?? []).some((r) => r.id === id)
            )
          : (res.catalogFree ?? []).map((r) => r.id)
      );
      setBench((prev) =>
        prev
          ? {
              ...prev,
              availableFree: res.availableFree,
              catalogFree: res.catalogFree,
              selectedRosterIds: res.selection.rosterIds,
              freeProviders: res.freeProviders ?? prev.freeProviders,
            }
          : prev
      );
      setPickerOpen(false);
      toast.success(
        draftIds.length === 0 ||
          draftIds.length === (res.catalogFree?.length ?? 0)
          ? `Benching all ${res.catalogFree?.length ?? 0} suite-fit free models`
          : `Benching ${draftIds.length} free models`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not save model selection"
      );
    } finally {
      setSavingSelection(false);
    }
  };

  const scoreCell = useCallback(
    (skillId: string, rosterId: string): AdminBenchSkillScore | undefined => {
      return liveScores.find(
        (r) => r.skillId === skillId && r.rosterId === rosterId
      );
    },
    [liveScores]
  );

  const stats = useMemo(() => {
    const measured = liveScores.length;
    const passed = liveScores.filter((r) => r.ok).length;
    const latencies = liveScores
      .map((r) => r.latencyMs)
      .filter((n): n is number => typeof n === "number" && n > 0);
    const scores = liveScores.map((r) => r.score).filter(Number.isFinite);
    return {
      freeCount: freeRoster.length,
      measured,
      passed,
      failed: measured - passed,
      passRate: measured > 0 ? passed / measured : null,
      medianLatencyMs: median(latencies),
      avgScore:
        scores.length > 0
          ? scores.reduce((a, b) => a + b, 0) / scores.length
          : null,
    };
  }, [freeRoster.length, liveScores]);

  const skillLeaders = useMemo(() => {
    const bySkill = new Map<string, RankRow[]>();
    for (const skillId of skillIds) {
      const rows = liveScores
        .filter((r) => r.skillId === skillId)
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (a.ok !== b.ok) return a.ok ? -1 : 1;
          return (a.latencyMs ?? 1e9) - (b.latencyMs ?? 1e9);
        })
        .map((cell, i) => ({
          rank: i + 1,
          rosterId: cell.rosterId,
          provider: cell.provider,
          model: cell.model,
          score: cell.score,
          ok: cell.ok,
          latencyMs: cell.latencyMs,
          chatId: cell.chatId,
          skillId: cell.skillId,
          cell,
        }));
      bySkill.set(skillId, rows);
    }
    return bySkill;
  }, [liveScores, skillIds]);

  const overallLeaders = useMemo(() => {
    const byRoster = new Map<
      string,
      {
        rosterId: string;
        provider: string;
        model: string;
        scores: number[];
        oks: number;
        latencies: number[];
      }
    >();
    for (const row of liveScores) {
      const cur = byRoster.get(row.rosterId) ?? {
        rosterId: row.rosterId,
        provider: row.provider,
        model: row.model,
        scores: [],
        oks: 0,
        latencies: [],
      };
      cur.scores.push(row.score);
      if (row.ok) cur.oks += 1;
      if (row.latencyMs != null) cur.latencies.push(row.latencyMs);
      byRoster.set(row.rosterId, cur);
    }
    return [...byRoster.values()]
      .map((r) => ({
        rosterId: r.rosterId,
        provider: r.provider,
        model: r.model,
        avg:
          r.scores.reduce((a, b) => a + b, 0) / Math.max(1, r.scores.length),
        skills: r.scores.length,
        passRate: r.scores.length > 0 ? r.oks / r.scores.length : 0,
        medianLatencyMs: median(r.latencies),
      }))
      .sort((a, b) => {
        if (b.avg !== a.avg) return b.avg - a.avg;
        return b.passRate - a.passRate;
      });
  }, [liveScores]);

  const skillAvgChartData = useMemo(
    () =>
      skillIds.map((skillId) => {
        const rows = liveScores.filter((r) => r.skillId === skillId);
        const avg =
          rows.length > 0
            ? rows.reduce((a, r) => a + r.score, 0) / rows.length
            : 0;
        return {
          skill: SKILL_LABELS[skillId] ?? skillId,
          skillId,
          avg: Number(avg.toFixed(2)),
          n: rows.length,
        };
      }),
    [liveScores, skillIds]
  );

  const outcomeChartData = useMemo(
    () => [
      { name: "ok", value: stats.passed, fill: "var(--color-ok)" },
      { name: "fail", value: stats.failed, fill: "var(--color-fail)" },
    ],
    [stats.failed, stats.passed]
  );

  const latencyChartData = useMemo(
    () =>
      overallLeaders
        .filter((r) => r.medianLatencyMs != null)
        .slice(0, 10)
        .map((r) => ({
          model: shortModel(r.model),
          rosterId: r.rosterId,
          latencySec: Number(((r.medianLatencyMs ?? 0) / 1000).toFixed(2)),
        })),
    [overallLeaders]
  );

  const progressValue = useMemo(() => {
    if (slots.length === 0) return 0;
    const done = slots.filter(
      (s) => s.status === "ok" || s.status === "fail"
    ).length;
    return Math.round((done / slots.length) * 100);
  }, [slots]);

  const slotStats = useMemo(() => {
    const ok = slots.filter((s) => s.status === "ok").length;
    const fail = slots.filter((s) => s.status === "fail").length;
    const running = slots.some((s) => s.status === "running");
    const done = ok + fail;
    return { ok, fail, running, done, total: slots.length };
  }, [slots]);

  const openBenchChat = useCallback(
    (chatId: string) => {
      openPanel({ tab: "chat", agentId: "intelligence", chatId });
    },
    [openPanel]
  );

  const showSlotEvidence = useCallback((slot: RunSlot, skillId?: string) => {
    setEvidence({
      title: `${slot.provider}/${slot.model}`,
      rosterId: slot.rosterId,
      provider: slot.provider,
      model: slot.model,
      skillId,
      score: slot.score,
      ok: slot.status === "ok",
      latencyMs: slot.latencyMs,
      chatId: slot.chatId,
      gates: slot.gates,
      evidence: slot.evidence,
      cause: slot.cause,
    });
  }, []);

  const showScoreEvidence = useCallback((cell: AdminBenchSkillScore) => {
    setEvidence({
      title: `${cell.provider}/${cell.model}`,
      rosterId: cell.rosterId,
      provider: cell.provider,
      model: cell.model,
      skillId: cell.skillId,
      score: cell.score,
      ok: cell.ok,
      latencyMs: cell.latencyMs,
      chatId: cell.chatId,
      gates: cell.gates,
      evidence: cell.evidence,
      cause: cell.error,
    });
    setMainTab("run");
  }, []);

  const runSuite = async (
    suiteId: string,
    label: string,
    opts?: { candidate?: "roster" | "auto" | "compare"; rosterId?: string }
  ) => {
    if (!signedIn || busy) return;
    if (effectivePlane === "platform" && !isAdmin) return;
    const candidate = opts?.candidate ?? "roster";
    const suiteToolSet =
      suites.find((s) => s.id === suiteId)?.toolSet ?? null;
    const runTrials = ARTIFACT_SUITE_IDS.has(suiteId) ? trials : 1;
    const pinId =
      opts?.rosterId?.trim() ||
      (focusRosterId !== FOCUS_ALL ? focusRosterId : "");

    setBusy(true);
    setActiveSuiteId(suiteId);
    setEvidence(null);
    setMainTab("run");

    // Load suite-fit free pool for THIS suite (not the prior FAQ/chat focus).
    let roster: AdminBenchRosterRow[] = [];
    if (candidate !== "auto" && !isCliBenchAgent) {
      try {
        const snap =
          effectivePlane === "platform"
            ? await fetchAdminAutoRouterBench({
                agentId: benchAgentId,
                suiteId,
                toolSet: suiteToolSet,
              })
            : await fetchUserAutoRouterBench({
                agentId: benchAgentId,
                suiteId,
                toolSet: suiteToolSet,
              });
        applyCatalogFromSnap(snap);
        const pool =
          snap.availableFree && snap.availableFree.length > 0
            ? snap.availableFree
            : (snap.catalogFree ?? []);
        if (pinId) {
          const pinned =
            pool.find((r) => r.id === pinId) ??
            (snap.catalogFree ?? []).find((r) => r.id === pinId) ??
            focusEntry;
          roster = pinned ? [pinned] : [];
        } else {
          roster = pool.slice(0, 24);
        }
      } catch (err) {
        setBusy(false);
        toast.error(
          err instanceof Error
            ? err.message
            : "Could not load suite-fit models for this mission"
        );
        return;
      }
      if (roster.length === 0) {
        setBusy(false);
        toast.error(
          pinId
            ? `Focus model ${pinId} is not in the suite-fit pool for this mission.`
            : effectivePlane === "platform"
              ? "No suite-fit free models with Admin keys for this mission."
              : "No suite-fit free models with your Vault keys for this mission."
        );
        return;
      }
    }

    const initial: RunSlot[] = isCliBenchAgent
      ? [
          {
            rosterId: benchAgentId,
            provider: "opencode",
            model: "opencode/big-pickle",
            status: "queued",
          },
        ]
      : candidate === "auto"
        ? [
            {
              rosterId: "auto",
              provider: "godmode",
              model: "auto",
              status: "queued",
            },
          ]
        : roster.map((r) => ({
            rosterId: r.id,
            provider: r.provider,
            model: r.model,
            status: "queued",
          }));
    if (candidate === "compare") {
      initial.push({
        rosterId: "auto",
        provider: "godmode",
        model: "auto",
        status: "queued",
      });
    }
    setSlots(initial);
    const focusLabel =
      roster.length === 1
        ? `${roster[0]!.provider}/${roster[0]!.model}`
        : null;
    toast.message(
      candidate === "auto"
        ? "Running Auto candidate"
        : candidate === "compare"
          ? `Compare Auto vs ${roster.length} suite-fit models`
          : focusLabel
            ? `Running one model: ${focusLabel}`
            : `Running suite-fit free baseline: ${roster.length} models`,
      { description: `${label} · experiment=${experiment}` }
    );

    let okCount = 0;
    let failCount = 0;

    const runOne = async (
      entry: { id: string; provider: string; model: string } | "auto",
      slotIndex: number,
      cand: "roster" | "auto"
    ) => {
      setSlots((prev) =>
        prev.map((s, idx) =>
          idx === slotIndex ? { ...s, status: "running" } : s
        )
      );
      try {
        const harnessProfile =
          experiment === "harness" &&
          entry !== "auto" &&
          (entry.provider === "local" || /gemma/i.test(entry.model))
            ? "gemma-4"
            : experiment === "harness"
              ? "gemma-4"
              : undefined;
        const res =
          effectivePlane === "platform"
            ? await runAdminAutoRouterBench({
                suiteId,
                agentId: benchAgentId,
                mode: "dogfood",
                candidate: cand,
                experiment,
                trials: runTrials,
                ...(harnessProfile ? { harnessProfile } : {}),
                ...(cand === "roster" && entry !== "auto"
                  ? { rosterIds: [entry.id] }
                  : {}),
              })
            : await runUserAutoRouterBench({
                suiteId,
                agentId: benchAgentId,
                candidate: cand,
                experiment,
                trials: runTrials,
                ...(harnessProfile ? { harnessProfile } : {}),
                ...(cand === "roster" && entry !== "auto"
                  ? { rosterIds: [entry.id] }
                  : {}),
              });
        const targetRosterId =
          cand === "auto"
            ? "auto"
            : entry === "auto"
              ? "auto"
              : entry.id;
        const skillId =
          typeof res.skillId === "string" ? res.skillId : undefined;
        const skillRow = (
          Array.isArray(res.records) ? res.records : []
        ).find(
          (r): r is AdminBenchSkillScore =>
            "skillId" in r &&
            typeof (r as AdminBenchSkillScore).skillId === "string" &&
            (r as AdminBenchSkillScore).rosterId === targetRosterId &&
            (!skillId || (r as AdminBenchSkillScore).skillId === skillId)
        );
        const fromBench = (res.bench.skillScores ?? []).find(
          (r) =>
            r.rosterId === targetRosterId &&
            (!skillId || r.skillId === skillId)
        );
        const hit = skillRow ?? fromBench;
        const trialRows = (
          Array.isArray(res.records) ? res.records : []
        ).filter(
          (r): r is AdminBenchSkillScore =>
            "skillId" in r &&
            typeof (r as AdminBenchSkillScore).skillId === "string" &&
            (r as AdminBenchSkillScore).rosterId === targetRosterId &&
            (!skillId || (r as AdminBenchSkillScore).skillId === skillId)
        );
        const passedTrials = trialRows.filter((r) => r.ok === true).length;
        const ok =
          trialRows.length > 0
            ? trialRows.every((r) => r.ok === true)
            : hit?.ok === true;
        if (ok) okCount += 1;
        else failCount += 1;

        setSlots((prev) =>
          prev.map((s, idx) =>
            idx === slotIndex
              ? {
                  ...s,
                  status: ok ? "ok" : "fail",
                  score:
                    trialRows.length > 0
                      ? passedTrials / trialRows.length
                      : hit?.score,
                  latencyMs: hit?.latencyMs,
                  cause: hit?.error,
                  chatId: hit?.chatId,
                  gates: hit?.gates,
                  evidence: hit?.evidence,
                  passed: trialRows.length > 0 ? passedTrials : undefined,
                  trialTotal: trialRows.length > 0 ? trialRows.length : undefined,
                }
              : s
          )
        );
        if (res.bench.skillScores) setLiveScores(res.bench.skillScores);
        if (res.bench.events) setLiveEvents(res.bench.events);
        if (res.bench.autoSummary) setAutoSummaries(res.bench.autoSummary);
        if (
          res.bench.bestBySkill ||
          res.bench.roster ||
          res.bench.availableFree
        ) {
          setBench((prev) =>
            prev
              ? {
                  ...prev,
                  updatedAt: res.bench.updatedAt,
                  skillScores: res.bench.skillScores ?? prev.skillScores,
                  bestBySkill: res.bench.bestBySkill ?? prev.bestBySkill,
                  events: res.bench.events ?? prev.events,
                  roster: res.bench.roster ?? prev.roster,
                  availableFree:
                    res.bench.availableFree ?? prev.availableFree,
                  autoSummary: res.bench.autoSummary ?? prev.autoSummary,
                }
              : prev
          );
        }
      } catch (err) {
        failCount += 1;
        const cause =
          err instanceof Error ? err.message : "Bench run failed";
        setSlots((prev) =>
          prev.map((s, idx) =>
            idx === slotIndex ? { ...s, status: "fail", cause } : s
          )
        );
      }
    };

    if (isCliBenchAgent) {
      const slot = initial[0]!;
      await runOne(
        {
          id: slot.rosterId,
          provider: slot.provider,
          model: slot.model,
        },
        0,
        "roster"
      );
    } else if (candidate === "auto") {
      await runOne("auto", 0, "auto");
    } else {
      for (let i = 0; i < roster.length; i++) {
        const entry = roster[i]!;
        await runOne(entry, i, "roster");
      }
      if (candidate === "compare") {
        await runOne("auto", roster.length, "auto");
      }
    }

    setBusy(false);
    setActiveSuiteId(null);
    if (failCount === 0) {
      toast.success(`${label}: ${okCount} models ok`);
    } else {
      toast.message(`${label}: ${okCount} ok, ${failCount} failed`, {
        description: "Open a slot or score cell to inspect gates and chat.",
      });
    }
    reload();
  };

  if (!signedIn) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 py-3">
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Sign in required</EmptyTitle>
            <EmptyDescription>
              Sign in to run User Inference dogfood against your Vault keys.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  if (loading && !bench) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        Loading benchmarks…
      </div>
    );
  }

  const latestRuns = liveEvents.slice(0, 24);
  const hasScores = liveScores.length > 0;
  const isUserPlane = effectivePlane === "user";
  const planeTitle = isIntelligenceAgent
    ? isUserPlane
      ? "Intelligence · User Inference benchmarks"
      : "Intelligence · GodMode Inference benchmarks"
    : `${agentLabel} benchmarks`;
  const planeBlurb = isIntelligenceAgent
    ? isUserPlane
      ? "Dogfood free catalog models keyed in your Vault. Scores stay private and feed only Intelligence User Auto. Each run writes a real bench:… chat."
      : "Platform free-catalog dogfood (keyed providers). Scores drive Intelligence Admin Auto routing priors."
    : `Missions owned by ${agentLabel}. Scores feed only this agent's Auto prior (never Intelligence). Possess another agent to switch benches.`;
  const catalogCount = catalogFree.length;
  const selectingSubset =
    catalogCount > 0 &&
    selectedIds.length > 0 &&
    selectedIds.length < catalogCount;
  const freeKeysLabel = selectingSubset
    ? `${stats.freeCount} of ${catalogCount} suite-fit free models selected`
    : catalogCount > 0
      ? `${catalogCount} suite-fit free models (keyed chat/tools)`
      : isUserPlane
        ? "Zero-cost chat/tool catalog rows with your Vault keys"
        : "Zero-cost chat/tool catalog rows with Admin keys";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-3 py-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <FlaskConicalIcon className="size-4 text-primary" />
                  <h2 className="text-sm font-medium">{planeTitle}</h2>
                </div>
                <p className="max-w-xl text-xs text-muted-foreground">
                  {planeBlurb}
                </p>
                {isAdmin ? (
                  <div className="flex flex-wrap gap-1 pt-1">
                    <Button
                      size="sm"
                      variant={
                        effectivePlane === "platform" ? "default" : "outline"
                      }
                      disabled={busy}
                      onClick={() => setPlane("platform")}
                    >
                      GodMode Inference
                    </Button>
                    <Button
                      size="sm"
                      variant={
                        effectivePlane === "user" ? "default" : "outline"
                      }
                      disabled={busy}
                      onClick={() => setPlane("user")}
                    >
                      User Inference
                    </Button>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-1 pt-1">
                  {(
                    [
                      ["fresh", "Fresh"],
                      ["harness", "Harness"],
                      ["scaffold", "Scaffold"],
                    ] as const
                  ).map(([id, label]) => (
                    <Button
                      key={id}
                      size="sm"
                      variant={experiment === id ? "secondary" : "ghost"}
                      disabled={busy}
                      onClick={() => setExperiment(id)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Trials
                  </span>
                  <Select
                    value={String(trials)}
                    onValueChange={(value) => setTrials(Number(value) || 1)}
                    disabled={busy}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-8 w-20 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 3, 5, 10].map((value) => (
                        <SelectItem key={value} value={String(value)}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={focusRosterId}
                    onValueChange={(id) => {
                      if (id) setFocusRosterId(id);
                    }}
                    disabled={busy || focusOptions.length === 0}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-8 min-w-[220px] max-w-[360px] text-xs"
                    >
                      <SelectValue placeholder="Focus model">
                        {focusEntry
                          ? `${focusEntry.provider}/${focusEntry.model}${
                              focusEntry.band ? ` · ${focusEntry.band}` : ""
                            }`
                          : "All suite-fit (baseline, cap 24)"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value={FOCUS_ALL}>
                        All suite-fit (baseline, cap 24)
                      </SelectItem>
                      {focusOptions.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.provider}/{r.model}
                          {r.band ? ` · ${r.band}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {focusEntry ? (
                    <Badge variant="secondary" className="text-[9px]">
                      One model
                    </Badge>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {suites.map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant={
                      activeSuiteId === s.id ? "default" : "outline"
                    }
                    disabled={
                      busy || (!isCliBenchAgent && freeRoster.length === 0)
                    }
                    onClick={() => void runSuite(s.id, s.label)}
                  >
                    {busy && activeSuiteId === s.id ? (
                      <Loader2Icon
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                    ) : (
                      <PlayIcon data-icon="inline-start" />
                    )}
                    {s.label}
                  </Button>
                ))}
                {suites[0] && !isCliBenchAgent ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || freeRoster.length === 0}
                    onClick={() =>
                      void runSuite(suites[0]!.id, suites[0]!.label, {
                        candidate: "compare",
                      })
                    }
                  >
                    Compare Auto
                  </Button>
                ) : null}
                {isAdmin ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void runPreflight()}
                  >
                    Preflight
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || catalogFree.length === 0}
                  onClick={openPicker}
                >
                  <Settings2Icon data-icon="inline-start" />
                  Models
                  {selectingSubset ? (
                    <Badge variant="secondary" className="ml-1 text-[9px]">
                      {stats.freeCount}/{catalogCount}
                    </Badge>
                  ) : catalogCount > 0 ? (
                    <Badge variant="secondary" className="ml-1 text-[9px]">
                      {catalogCount}
                    </Badge>
                  ) : null}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || acceptProbing || !signedIn}
                  onClick={() => void runAcceptProbe()}
                >
                  {acceptProbing ? (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <FlaskConicalIcon data-icon="inline-start" />
                  )}
                  Accept probe
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || acceptProbing}
                  onClick={() => reload()}
                >
                  Refresh
                </Button>
              </div>
            </div>

            {Object.keys(autoSummaries).length > 0 ? (
              <Card size="sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Auto vs roster</CardTitle>
                  <CardDescription>
                    Where GodMode Auto ranks on the same mission set
                    (execution score, pick, regret vs best pinned).
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-xs">
                  {Object.values(autoSummaries).map((row) => (
                    <div
                      key={row.skillId}
                      className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-2 last:border-0 last:pb-0"
                    >
                      <Badge variant="outline">
                        {SKILL_LABELS[row.skillId] ?? row.skillId}
                      </Badge>
                      {row.auto ? (
                        <>
                          <span>
                            Auto {row.auto.score.toFixed(2)}
                            {row.auto.chosenRosterId
                              ? ` → ${row.auto.chosenRosterId}`
                              : ""}
                          </span>
                          <span className="text-muted-foreground">
                            rank {row.executionRank ?? "—"} · regret{" "}
                            {row.regretVsBest != null
                              ? row.regretVsBest.toFixed(2)
                              : "—"}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          No Auto run yet. Use Compare Auto.
                        </span>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}

            {!isIntelligenceAgent && suites.length === 0 && !loading ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>No benches for {agentLabel}</EmptyTitle>
                  <EmptyDescription>
                    Add a bench contract on a workflow owned by this agent
                    (Workflows → graph → bench). Intelligence core missions stay
                    on Intelligence.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {isUserPlane && freeRoster.length === 0 && !loading ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>No Vault-keyed free models</EmptyTitle>
                  <EmptyDescription>
                    Add provider keys under Vault → Inference, then refresh.
                    User benches only run against your Vault supply.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Card size="sm">
                <CardHeader className="pb-1">
                  <CardDescription>Free baseline</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {stats.freeCount}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1.5 text-[11px] text-muted-foreground">
                  <span>{freeKeysLabel}</span>
                  {catalogCount > 0 ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      className="h-6 w-fit px-2 text-[10px]"
                      disabled={busy}
                      onClick={openPicker}
                    >
                      Choose models / providers
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
              <Card size="sm">
                <CardHeader className="pb-1">
                  <CardDescription>Scores logged</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {stats.measured}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-[11px] text-muted-foreground">
                  {stats.avgScore != null
                    ? `Avg ${stats.avgScore.toFixed(2)} across skills`
                    : "Run a suite to measure"}
                </CardContent>
              </Card>
              <Card size="sm">
                <CardHeader className="pb-1">
                  <CardDescription>Pass rate</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {stats.passRate != null
                      ? `${Math.round(stats.passRate * 100)}%`
                      : "—"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-[11px] text-muted-foreground">
                  {stats.passed} ok · {stats.failed} fail
                </CardContent>
              </Card>
              <Card size="sm">
                <CardHeader className="pb-1">
                  <CardDescription>Median latency</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {stats.medianLatencyMs != null
                      ? `${(stats.medianLatencyMs / 1000).toFixed(1)}s`
                      : "—"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-[11px] text-muted-foreground">
                  Across measured dogfood turns
                </CardContent>
              </Card>
            </div>
          </div>

          <Tabs value={mainTab} onValueChange={setMainTab}>
            <TabsList variant="line" className="w-full justify-start">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="boards">Leaderboards</TabsTrigger>
              <TabsTrigger value="matrix">Score matrix</TabsTrigger>
              <TabsTrigger value="run">
                Run
                {slotStats.running ? (
                  <Badge variant="secondary" className="ml-1 text-[9px]">
                    live
                  </Badge>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="log">Log</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="flex flex-col gap-4 pt-3">
              {!hasScores ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>No scores yet</EmptyTitle>
                    <EmptyDescription>
                      Run Trivial FAQ (or another suite) to fill charts and
                      leaderboards from{" "}
                      {stats.freeCount === 1
                        ? "the 1 free model"
                        : `the ${stats.freeCount} free models`}
                      .
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <>
                  <div className="grid gap-3 lg:grid-cols-2">
                    <Card size="sm">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                          Average score by skill
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Mean dogfood score (0–1) across measured roster rows
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <ChartContainer
                          config={skillAvgChartConfig}
                          className="aspect-[4/3] w-full"
                        >
                          <BarChart
                            accessibilityLayer
                            data={skillAvgChartData}
                            margin={{ left: 8, right: 8, top: 8 }}
                          >
                            <CartesianGrid vertical={false} />
                            <XAxis
                              dataKey="skill"
                              tickLine={false}
                              axisLine={false}
                              tickMargin={8}
                            />
                            <YAxis
                              domain={[0, 1]}
                              tickLine={false}
                              axisLine={false}
                              width={28}
                            />
                            <ChartTooltip
                              content={
                                <ChartTooltipContent
                                  formatter={(value, _name, item) => (
                                    <span>
                                      {String(value)} · n=
                                      {String(
                                        (item?.payload as { n?: number })?.n ??
                                          0
                                      )}
                                    </span>
                                  )}
                                />
                              }
                            />
                            <Bar
                              dataKey="avg"
                              fill="var(--color-avg)"
                              radius={4}
                            />
                          </BarChart>
                        </ChartContainer>
                      </CardContent>
                    </Card>

                    <Card size="sm">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                          Pass vs fail
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Gate outcomes across all skill × model cells
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <ChartContainer
                          config={outcomeChartConfig}
                          className="mx-auto aspect-square max-h-[240px]"
                        >
                          <PieChart>
                            <ChartTooltip
                              content={<ChartTooltipContent nameKey="name" />}
                            />
                            <Pie
                              data={outcomeChartData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={48}
                              strokeWidth={2}
                            >
                              {outcomeChartData.map((entry) => (
                                <Cell
                                  key={entry.name}
                                  fill={entry.fill}
                                />
                              ))}
                            </Pie>
                          </PieChart>
                        </ChartContainer>
                        <div className="mt-2 flex justify-center gap-3 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[var(--chart-1)]" />
                            Passed {stats.passed}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[var(--chart-3)]" />
                            Failed {stats.failed}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid gap-3 lg:grid-cols-2">
                    <Card size="sm">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                          Latency leaders
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Median turn time for top overall models (lower is
                          better)
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        {latencyChartData.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No latency samples yet.
                          </p>
                        ) : (
                          <ChartContainer
                            config={latencyChartConfig}
                            className="aspect-[4/3] w-full"
                          >
                            <BarChart
                              accessibilityLayer
                              data={latencyChartData}
                              layout="vertical"
                              margin={{ left: 8, right: 12 }}
                            >
                              <CartesianGrid horizontal={false} />
                              <YAxis
                                dataKey="model"
                                type="category"
                                tickLine={false}
                                axisLine={false}
                                width={88}
                                tick={{ fontSize: 10 }}
                              />
                              <XAxis
                                type="number"
                                tickLine={false}
                                axisLine={false}
                              />
                              <ChartTooltip
                                content={<ChartTooltipContent />}
                              />
                              <Bar
                                dataKey="latencySec"
                                fill="var(--color-latencySec)"
                                radius={4}
                              />
                            </BarChart>
                          </ChartContainer>
                        )}
                      </CardContent>
                    </Card>

                    <Card size="sm">
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <TrophyIcon className="size-3.5" />
                          Overall board
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Average score across skills measured for each roster
                          id
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-8">#</TableHead>
                              <TableHead>Model</TableHead>
                              <TableHead className="text-right">Avg</TableHead>
                              <TableHead className="text-right">Pass</TableHead>
                              <TableHead className="text-right">Lat</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {overallLeaders.slice(0, 8).map((row, i) => (
                              <TableRow key={row.rosterId}>
                                <TableCell className="font-mono text-[10px] text-muted-foreground">
                                  {i + 1}
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-mono text-[11px]">
                                      {shortModel(row.model)}
                                    </span>
                                    <span className="text-[9px] text-muted-foreground">
                                      {row.provider} · {row.rosterId}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-right font-mono text-[11px] tabular-nums">
                                  {row.avg.toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right font-mono text-[11px] tabular-nums">
                                  {Math.round(row.passRate * 100)}%
                                </TableCell>
                                <TableCell className="text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                                  {row.medianLatencyMs != null
                                    ? `${(row.medianLatencyMs / 1000).toFixed(1)}s`
                                    : "—"}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="boards" className="flex flex-col gap-4 pt-3">
              {!hasScores ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>No leaderboards yet</EmptyTitle>
                    <EmptyDescription>
                      Run dogfood suites to rank models per skill.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  {skillIds.map((skillId) => {
                    const rows = skillLeaders.get(skillId) ?? [];
                    const chartData = rows.slice(0, 8).map((r) => ({
                      model: shortModel(r.model),
                      score: Number(r.score.toFixed(2)),
                      rosterId: r.rosterId,
                    }));
                    return (
                      <Card key={skillId} size="sm">
                        <CardHeader className="pb-2">
                          <CardTitle className="flex items-center gap-2 text-sm">
                            <TrophyIcon className="size-3.5 text-primary" />
                            {SKILL_LABELS[skillId] ?? skillId}
                          </CardTitle>
                          <CardDescription className="font-mono text-[10px]">
                            {skillId} · {rows.length} measured
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                          {chartData.length > 0 ? (
                            <ChartContainer
                              config={scoreChartConfig}
                              className="aspect-[16/9] w-full"
                            >
                              <BarChart
                                accessibilityLayer
                                data={chartData}
                                layout="vertical"
                                margin={{ left: 4, right: 8 }}
                              >
                                <YAxis
                                  dataKey="model"
                                  type="category"
                                  width={80}
                                  tickLine={false}
                                  axisLine={false}
                                  tick={{ fontSize: 10 }}
                                />
                                <XAxis
                                  type="number"
                                  domain={[0, 1]}
                                  hide
                                />
                                <ChartTooltip
                                  content={<ChartTooltipContent />}
                                />
                                <Bar
                                  dataKey="score"
                                  fill="var(--color-score)"
                                  radius={4}
                                />
                              </BarChart>
                            </ChartContainer>
                          ) : null}
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-8">#</TableHead>
                                <TableHead>Model</TableHead>
                                <TableHead className="text-right">
                                  Score
                                </TableHead>
                                <TableHead className="w-[72px]" />
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {rows.slice(0, 8).map((row) => (
                                <TableRow key={`${skillId}-${row.rosterId}`}>
                                  <TableCell className="font-mono text-[10px] text-muted-foreground">
                                    {row.rank}
                                  </TableCell>
                                  <TableCell>
                                    <button
                                      type="button"
                                      className="flex flex-col gap-0.5 text-left hover:underline"
                                      onClick={() =>
                                        showScoreEvidence(row.cell)
                                      }
                                    >
                                      <span className="font-mono text-[11px]">
                                        {shortModel(row.model)}
                                      </span>
                                      <span className="text-[9px] text-muted-foreground">
                                        {row.provider}
                                        {row.latencyMs != null
                                          ? ` · ${(row.latencyMs / 1000).toFixed(1)}s`
                                          : ""}
                                      </span>
                                    </button>
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Badge
                                      variant={
                                        row.ok ? "default" : "destructive"
                                      }
                                      className="font-mono text-[10px] tabular-nums"
                                    >
                                      {row.score.toFixed(2)}
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    {row.chatId ? (
                                      <Button
                                        size="xs"
                                        variant="ghost"
                                        className="h-6 px-2 text-[10px]"
                                        onClick={() =>
                                          openBenchChat(row.chatId!)
                                        }
                                      >
                                        Open
                                      </Button>
                                    ) : null}
                                  </TableCell>
                                </TableRow>
                              ))}
                              {rows.length === 0 ? (
                                <TableRow>
                                  <TableCell
                                    colSpan={4}
                                    className="text-xs text-muted-foreground"
                                  >
                                    No scores for this skill yet.
                                  </TableCell>
                                </TableRow>
                              ) : null}
                            </TableBody>
                          </Table>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="matrix" className="flex flex-col gap-3 pt-3">
              <Card size="sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Skill × model matrix</CardTitle>
                  <CardDescription className="text-xs">
                    Click a cell for gates, evidence, and Open chat.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {rosterCols.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No scores yet. Run a suite above.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[520px] border-collapse text-left">
                        <thead>
                          <tr>
                            <th className="sticky left-0 bg-background px-2 py-1.5 text-[10px] font-medium text-muted-foreground">
                              Skill
                            </th>
                            {rosterCols.map((r) => (
                              <th
                                key={r.id}
                                className="px-1.5 py-1.5 text-center font-mono text-[9px] font-normal text-muted-foreground"
                                title={`${r.provider}/${r.model}`}
                              >
                                <span className="line-clamp-2 max-w-[72px]">
                                  {shortModel(r.model)}
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {skillIds.map((skillId) => (
                            <tr
                              key={skillId}
                              className="border-t border-border/60"
                            >
                              <td className="sticky left-0 bg-background px-2 py-2 font-mono text-[10px]">
                                {SKILL_LABELS[skillId] ?? skillId}
                              </td>
                              {rosterCols.map((r) => {
                                const cell = scoreCell(skillId, r.id);
                                const score = cell?.score;
                                return (
                                  <td
                                    key={r.id}
                                    className="px-1.5 py-2 align-middle"
                                  >
                                    <button
                                      type="button"
                                      disabled={!cell}
                                      className={cn(
                                        "mx-auto flex h-9 w-14 flex-col justify-end overflow-hidden rounded-md border border-border/50 p-1",
                                        cell &&
                                          !cell.ok &&
                                          "opacity-70",
                                        cell &&
                                          "cursor-pointer hover:ring-1 hover:ring-primary/40",
                                        !cell && "cursor-default"
                                      )}
                                      title={
                                        cell
                                          ? `${cell.provider}/${cell.model}: ${cell.score.toFixed(2)}${cell.ok ? "" : " (failed)"}${cell.chatId ? ` · ${cell.chatId}` : ""}`
                                          : "No score"
                                      }
                                      onClick={() => {
                                        if (cell) showScoreEvidence(cell);
                                      }}
                                    >
                                      <div className="mt-auto h-5 w-full overflow-hidden rounded-sm bg-muted/80">
                                        <div
                                          className={cn(
                                            "h-full rounded-sm transition-all duration-500",
                                            scoreTone(score)
                                          )}
                                          style={{
                                            width: scoreBarWidth(score),
                                          }}
                                        />
                                      </div>
                                      <span className="mt-0.5 text-center font-mono text-[9px] tabular-nums text-muted-foreground">
                                        {score != null
                                          ? score.toFixed(2)
                                          : "—"}
                                      </span>
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="run" className="flex flex-col gap-4 pt-3">
              {slots.length > 0 ? (
                <Card size="sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Live run</CardTitle>
                    <CardDescription className="text-xs">
                      {slotStats.running
                        ? `Running free baseline: ${slotStats.total} models.`
                        : `Run finished: ${slotStats.ok} ok, ${slotStats.fail} failed.`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <Progress value={progressValue}>
                      <ProgressLabel>
                        {slotStats.running
                          ? `Running ${slotStats.done + 1}/${slotStats.total}`
                          : "Finished"}
                      </ProgressLabel>
                      <ProgressValue />
                    </Progress>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {slots.map((slot) => (
                        <button
                          key={slot.rosterId}
                          type="button"
                          className={cn(
                            "flex flex-col gap-1 rounded-md border border-border/60 bg-card/40 p-2 text-left transition-colors hover:bg-muted/40",
                            slot.status === "running" && "border-primary/50",
                            evidence?.rosterId === slot.rosterId &&
                              "ring-1 ring-primary/40"
                          )}
                          onClick={() =>
                            showSlotEvidence(
                              slot,
                              suites.find((s) => s.id === activeSuiteId)
                                ?.skillId ?? undefined
                            )
                          }
                        >
                          <div className="flex items-center gap-1.5">
                            <SlotIcon status={slot.status} />
                            <span className="truncate font-mono text-[10px]">
                              {slot.provider}/{shortModel(slot.model)}
                            </span>
                          </div>
                          {slot.status === "ok" ||
                          slot.status === "fail" ? (
                            <div className="flex flex-col gap-1">
                              <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {slot.score != null
                                  ? slot.score.toFixed(2)
                                  : "—"}
                                {slot.passed != null && slot.trialTotal != null
                                  ? ` · ${slot.passed}/${slot.trialTotal}`
                                  : ""}
                                {slot.latencyMs != null
                                  ? ` · ${(slot.latencyMs / 1000).toFixed(1)}s`
                                  : ""}
                              </p>
                              <GateChips gates={slot.gates} />
                              {slot.chatId ? (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  className="mt-0.5 h-6 w-fit px-2 text-[10px]"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openBenchChat(slot.chatId!);
                                  }}
                                >
                                  <MessageSquareIcon data-icon="inline-start" />
                                  Open chat
                                </Button>
                              ) : null}
                            </div>
                          ) : slot.status === "running" ? (
                            <p className="text-[10px] text-muted-foreground">
                              Intelligence turn in progress…
                            </p>
                          ) : (
                            <p className="text-[10px] text-muted-foreground">
                              Waiting…
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>No live run</EmptyTitle>
                    <EmptyDescription>
                      Start a suite from the buttons above. Progress and
                      evidence appear here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}

              {evidence ? (
                <Card size="sm">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <CardTitle className="text-sm">Evidence</CardTitle>
                        <CardDescription className="font-mono text-[10px]">
                          {evidence.title}
                          {evidence.skillId ? ` · ${evidence.skillId}` : ""}
                        </CardDescription>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {evidence.chatId ? (
                          <Button
                            size="sm"
                            onClick={() => openBenchChat(evidence.chatId!)}
                          >
                            <MessageSquareIcon data-icon="inline-start" />
                            Open chat
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEvidence(null)}
                        >
                          Close
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <Badge
                        variant={evidence.ok ? "default" : "destructive"}
                      >
                        {evidence.ok ? "ok" : "fail"}
                        {evidence.score != null
                          ? ` · ${evidence.score.toFixed(2)}`
                          : ""}
                      </Badge>
                      {evidence.latencyMs != null ? (
                        <span className="font-mono text-muted-foreground">
                          {(evidence.latencyMs / 1000).toFixed(1)}s
                        </span>
                      ) : null}
                    </div>
                    <GateChips gates={evidence.gates} />
                    {evidence.evidence ? (
                      <div className="rounded-md border border-border/60 bg-muted/30 p-2">
                        <p className="mb-1 text-[10px] font-medium text-muted-foreground">
                          Evidence snippet
                        </p>
                        <p className="whitespace-pre-wrap font-mono text-[11px]">
                          {evidence.evidence}
                        </p>
                      </div>
                    ) : null}
                    {evidence.cause ? (
                      <p className="font-mono text-[11px] text-destructive">
                        {evidence.cause}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>

            <TabsContent value="log" className="pt-3">
              {latestRuns.length === 0 ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>No runs logged</EmptyTitle>
                    <EmptyDescription>
                      Dogfood outcomes (ok and fail) appear here after a suite
                      finishes.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Card size="sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      Latest runs ({latestRuns.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                      provider_error = HTTP/supply. tool_gate_fail /
                      dogfood_fail = trajectory missed gates.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>Kind</TableHead>
                          <TableHead>Model</TableHead>
                          <TableHead>Cause</TableHead>
                          <TableHead className="w-[90px]">Trace</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {latestRuns.map((e) => {
                          const chatId =
                            e.gates && typeof e.gates.chatId === "string"
                              ? e.gates.chatId
                              : "";
                          return (
                            <TableRow
                              key={`${e.at}-${e.rosterId}-${e.suiteId}-${e.kind}`}
                            >
                              <TableCell className="whitespace-nowrap font-mono text-[10px] text-muted-foreground">
                                {e.at.slice(0, 19).replace("T", " ")}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    e.kind === "ok"
                                      ? "default"
                                      : e.kind === "provider_error"
                                        ? "destructive"
                                        : "secondary"
                                  }
                                  className="text-[10px]"
                                >
                                  {e.kind}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-mono text-[10px]">
                                {e.provider}/{shortModel(e.model)}
                              </TableCell>
                              <TableCell
                                className="max-w-[240px] truncate font-mono text-[10px] text-muted-foreground"
                                title={e.cause}
                              >
                                {e.cause.slice(0, 140)}
                              </TableCell>
                              <TableCell>
                                {chatId ? (
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    className="h-6 px-2 text-[10px]"
                                    onClick={() => openBenchChat(chatId)}
                                  >
                                    Open
                                  </Button>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground">
                                    —
                                  </span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </ScrollArea>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Free models to bench</DialogTitle>
            <DialogDescription>
              Pool is every zero-cost model from the Inference catalog whose
              provider has a key
              {isUserPlane ? " in your Vault" : " on the platform"}. Toggle a
              provider to add or remove all of its models, or pick individually.
              Empty selection benches the full pool.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2 border-b border-border py-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDraftIds(catalogFree.map((r) => r.id))}
            >
              Select all
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDraftIds([])}
            >
              Clear
            </Button>
            <span className="ml-auto self-center text-[11px] text-muted-foreground">
              {draftIds.length === 0
                ? `All ${catalogCount}`
                : `${draftIds.length} of ${catalogCount}`}
            </span>
          </div>
          <ScrollArea className="min-h-0 flex-1 pr-2">
            <div className="flex flex-col gap-3 py-2">
              {providersInCatalog.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No free keyed catalog models yet. Sync the Inference catalog
                  and ensure provider keys are set.
                </p>
              ) : (
                providersInCatalog.map(([provider, models]) => {
                  const ids = models.map((m) => m.id);
                  const selectedCount = ids.filter((id) =>
                    draftIds.includes(id)
                  ).length;
                  const allOn =
                    ids.length > 0 && selectedCount === ids.length;
                  const someOn = selectedCount > 0 && !allOn;
                  return (
                    <div
                      key={provider}
                      className="flex flex-col gap-2 rounded-md border border-border p-2"
                    >
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <Checkbox
                          checked={allOn}
                          indeterminate={someOn}
                          onCheckedChange={(v) =>
                            toggleProvider(provider, v === true)
                          }
                        />
                        <span className="capitalize">{provider}</span>
                        <Badge variant="outline" className="text-[9px]">
                          {selectedCount}/{models.length}
                        </Badge>
                      </label>
                      <div className="flex flex-col gap-1.5 pl-6">
                        {models.map((m) => {
                          const on = draftIds.includes(m.id);
                          return (
                            <label
                              key={m.id}
                              className="flex items-start gap-2 text-xs"
                            >
                              <Checkbox
                                className="mt-0.5"
                                checked={on}
                                onCheckedChange={(v) =>
                                  toggleDraftId(m.id, !!v)
                                }
                              />
                              <span className="flex min-w-0 flex-col gap-0.5">
                                <span className="truncate font-mono">
                                  {m.model}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {m.band}
                                  {m.capabilityScore != null
                                    ? ` · cap ${m.capabilityScore.toFixed(2)}`
                                    : ""}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
          <DialogFooter className="border-t border-border pt-3">
            <Button
              variant="ghost"
              disabled={savingSelection}
              onClick={() => setPickerOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={savingSelection || catalogFree.length === 0}
              onClick={() => void saveSelection()}
            >
              {savingSelection ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : null}
              Save selection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchGodModeInferenceConfig,
  updateGodModeInferenceConfig,
  fetchAdminGodModeInferenceHealth,
  fetchAdminGodModeInferenceGrants,
  createAdminGodModeInferenceGrant,
  revokeAdminGodModeInferenceGrant,
  revokeAllAdminGodModeInferenceGrants,
  setAdminDefaultTrialBudget,
  fetchAdminAutoRouter,
  resetAdminAutoRouterRoster,
  syncAdminAutoRouterFromCatalog,
  fetchAdminFreeProviders,
  fetchAdminInferenceModels,
  probeAdminInferenceProviders,
  syncAdminInferenceModels,
  type GodModeInferenceConfig,
  type GodModeInferenceProviderStatus,
  type AdminGodModeInferenceGrant,
  type AdminAutoRouterSnapshot,
  type AdminFreeProvider,
  type AdminProviderProbe,
  type AdminCatalogModelRow,
  type ModelAcceptProbeResult,
} from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

const TYPED_SAVE_KEYS = {
  openrouter: "openrouterApiKey",
  groq: "groqApiKey",
  google_ai: "googleAiApiKey",
  deepseek: "deepseekApiKey",
  zai: "zaiApiKey",
  dashscope: "dashscopeApiKey",
} as const;

type TypedId = keyof typeof TYPED_SAVE_KEYS;

function statusFor(
  cfg: GodModeInferenceConfig,
  id: string
): GodModeInferenceProviderStatus {
  switch (id) {
    case "openrouter":
      return cfg.openrouter;
    case "groq":
      return cfg.groq;
    case "google_ai":
      return cfg.googleAi;
    case "deepseek":
      return cfg.deepseek;
    case "zai":
      return cfg.zai;
    case "dashscope":
      return cfg.dashscope;
    case "local":
      return cfg.local;
    default:
      return (
        cfg.bag?.[id] ?? {
          connected: false,
          source: "none",
        }
      );
  }
}

/**
 * Admin → GodMode Inference supply: dense ops surface.
 * Keys never mix with the Vault user scope. Probe hits live /models + rate-limit headers.
 */
export function AdminGodModeInferencePanel() {
  const [cfg, setCfg] = useState<GodModeInferenceConfig | null>(null);
  const [health, setHealth] = useState<{
    activeGrants: number;
    totalSpentUsd: number;
    totalBudgetUsd: number;
    supplyReady: boolean;
    plansConfigured: number;
    defaultTrialBudgetUsd?: number;
  } | null>(null);
  const [grants, setGrants] = useState<AdminGodModeInferenceGrant[]>([]);
  const [defaultBudgetDraft, setDefaultBudgetDraft] = useState("0.10");
  const [complimentaryUserId, setComplimentaryUserId] = useState("");
  const [complimentaryBudget, setComplimentaryBudget] = useState("5");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [probing, setProbing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [freeProviders, setFreeProviders] = useState<AdminFreeProvider[]>([]);
  const [probes, setProbes] = useState<Record<string, AdminProviderProbe>>({});
  const [catalogRows, setCatalogRows] = useState<AdminCatalogModelRow[]>([]);
  const [modelFilterProvider, setModelFilterProvider] = useState("");
  const [modelFilterFreeOnly, setModelFilterFreeOnly] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [expandedProbe, setExpandedProbe] = useState<string | null>(null);
  const [lastAccept, setLastAccept] = useState<ModelAcceptProbeResult | null>(
    null
  );
  const [showGrants, setShowGrants] = useState(false);
  const [autoRouter, setAutoRouter] = useState<AdminAutoRouterSnapshot | null>(
    null
  );
  const reload = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetchGodModeInferenceConfig(),
      fetchAdminGodModeInferenceHealth().catch(() => null),
      fetchAdminGodModeInferenceGrants({ limit: 50, status: "active" }).catch(
        () => null
      ),
      fetchAdminAutoRouter().catch(() => null),
      fetchAdminFreeProviders().catch(() => null),
      fetchAdminInferenceModels().catch(() => null),
    ])
      .then(([config, h, g, auto, providers, catalog]) => {
        setCfg(config);
        setHealth(h);
        setGrants(g?.grants ?? []);
        setAutoRouter(auto);
        setFreeProviders(providers?.providers ?? []);
        setCatalogRows(catalog?.models ?? []);
        const budget =
          g?.defaultTrialBudgetUsd ??
          h?.defaultTrialBudgetUsd ??
          config.defaultTrialBudgetUsd;
        setDefaultBudgetDraft(String(budget));
      })
      .catch((err) =>
        toast.error(
          err instanceof Error ? err.message : "Failed to load GodMode Inference"
        )
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const providerRows = useMemo(() => {
    const fromApi = freeProviders.filter(
      (p) =>
        (p.auth === "api_key" || p.auth === "local") &&
        p.id !== "zai_coding" &&
        p.id !== "opencode_go"
    );
    if (fromApi.length > 0) return fromApi;
    return [
      "openrouter",
      "groq",
      "google_ai",
      "opencode_console",
      "deepseek",
      "zai",
      "dashscope",
      "local",
    ].map((id) => ({
      id,
      label:
        id === "zai"
          ? "Z.AI API key"
          : id === "opencode_console"
            ? "OpenCode"
            : id,
      signupUrl: "",
      baseUrl: "",
      auth: id === "local" ? "local" : "api_key",
      freeSlot: true,
      paidSlot: false,
      wave: "A",
      typedAdmin: id in TYPED_SAVE_KEYS,
      note: null,
    })) as AdminFreeProvider[];
  }, [freeProviders]);

  const save = async (patch: {
    deepseekApiKey?: string;
    zaiApiKey?: string;
    dashscopeApiKey?: string;
    openrouterApiKey?: string;
    groqApiKey?: string;
    googleAiApiKey?: string;
    freeProviderKeys?: Record<string, string>;
    defaultTrialBudgetUsd?: number;
  }) => {
    setBusy(true);
    try {
      const updated = await updateGodModeInferenceConfig(patch);
      setCfg(updated);
      setDrafts({});
      if (patch.defaultTrialBudgetUsd != null) {
        setDefaultBudgetDraft(String(updated.defaultTrialBudgetUsd));
      }
      toast.success("Supply updated");
      void fetchAdminAutoRouter()
        .then(setAutoRouter)
        .catch(() => null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const saveProvider = async (id: string) => {
    const value = (drafts[id] ?? "").trim();
    if (!value) return;
    if (id in TYPED_SAVE_KEYS) {
      const field = TYPED_SAVE_KEYS[id as TypedId];
      await save({ [field]: value });
      return;
    }
    await save({ freeProviderKeys: { [id]: value } });
  };

  const clearProvider = async (id: string) => {
    if (id in TYPED_SAVE_KEYS) {
      const field = TYPED_SAVE_KEYS[id as TypedId];
      await save({ [field]: "" });
      return;
    }
    await save({ freeProviderKeys: { [id]: "" } });
  };

  const runProbe = async (provider?: string) => {
    setProbing(true);
    try {
      const res = await probeAdminInferenceProviders(provider);
      setProbes((prev) => {
        const next = { ...prev };
        for (const p of res.probes) next[p.providerId] = p;
        return next;
      });
      if (res.catalogRows) {
        if (provider) {
          setCatalogRows((prev) => [
            ...prev.filter((r) => r.providerId !== provider),
            ...res.catalogRows!,
          ]);
        } else {
          setCatalogRows(res.catalogRows);
        }
      } else {
        const catalog = await fetchAdminInferenceModels().catch(() => null);
        if (catalog) setCatalogRows(catalog.models);
      }
      if (provider) setExpandedProbe(provider);
      else if (res.probes[0]) setExpandedProbe(res.probes[0].providerId);
      const ok = res.probes.filter((p) => p.ok).length;
      const accept = res.accept ?? null;
      setLastAccept(accept);
      if (accept) {
        const total = accept.okCount + accept.failCount;
        toast.success(
          `Probed ${ok}/${res.probes.length} providers · Accept ${accept.okCount}/${total} free models`
        );
      } else {
        toast.success(`Probed ${ok}/${res.probes.length} providers`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Probe failed");
    } finally {
      setProbing(false);
    }
  };

  const runCatalogSync = async () => {
    setSyncingCatalog(true);
    try {
      const res = await syncAdminInferenceModels({ probe: false });
      setCatalogRows(res.models);
      toast.success(
        res.modelsDev.fromCache
          ? `Catalog refreshed from cache (${res.models.length} models)`
          : `Synced models.dev · ${res.models.length} models`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Catalog sync failed");
    } finally {
      setSyncingCatalog(false);
    }
  };

  const filteredCatalogRows = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return catalogRows.filter((r) => {
      if (modelFilterProvider && r.providerId !== modelFilterProvider) {
        return false;
      }
      if (modelFilterFreeOnly && r.free !== true) return false;
      if (!q) return true;
      return (
        r.modelId.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q) ||
        r.providerLabel.toLowerCase().includes(q)
      );
    });
  }, [catalogRows, modelFilterFreeOnly, modelFilterProvider, modelSearch]);

  const acceptByModel = useMemo(() => {
    const map = new Map<string, { ok: boolean; latencyMs: number; error?: string }>();
    for (const row of lastAccept?.results ?? []) {
      map.set(`${row.provider}:${row.model}`, {
        ok: row.ok,
        latencyMs: row.latencyMs,
        error: row.error,
      });
    }
    return map;
  }, [lastAccept]);

  const revokeAll = async () => {
    setBusy(true);
    try {
      const res = await revokeAllAdminGodModeInferenceGrants();
      toast.success(`Revoked ${res.revoked} grants`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Revoke all failed");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !cfg) {
    return (
      <p className="text-sm text-muted-foreground">
        {loading ? "Loading…" : "Unable to load GodMode Inference config."}
      </p>
    );
  }

  const activeProbe = expandedProbe ? probes[expandedProbe] : null;

  return (
    <div className="flex flex-col gap-3">
      <Card size="sm">
        <CardHeader className="gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <SparklesIcon className="size-4" />
            GodMode Inference · Admin supply
          </CardTitle>
          <CardDescription className="text-xs">
            Onboarding pool only. Keys never mix with the Vault user scope. Same catalog,
            separate store. Probe uses live{" "}
            <code className="text-[10px]">/models</code>, then a tiny chat
            accept ping per free model (durable fails quarantine before dogfood).
          </CardDescription>
          <CardAction className="flex flex-wrap items-center gap-1.5">
            <Badge variant={cfg.configured ? "default" : "secondary"}>
              {cfg.configured ? "Supply ready" : "Not configured"}
            </Badge>
            <Badge variant={cfg.local?.ready ? "default" : "outline"}>
              Local {cfg.local?.ready ? "on" : "off"}
            </Badge>
            {health ? (
              <Badge variant="outline">
                {health.activeGrants} active grants
              </Badge>
            ) : null}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-[7rem] flex-col gap-1">
            <Label htmlFor="admin-trial-budget" className="text-xs">
              Trial budget USD
            </Label>
            <Input
              id="admin-trial-budget"
              className="h-8"
              type="number"
              min={0.01}
              step={0.01}
              value={defaultBudgetDraft}
              onChange={(e) => setDefaultBudgetDraft(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              const n = Number(defaultBudgetDraft);
              if (!Number.isFinite(n) || n <= 0) {
                toast.error("Enter a positive USD budget");
                return;
              }
              setBusy(true);
              void setAdminDefaultTrialBudget(n)
                .then((res) => {
                  setDefaultBudgetDraft(String(res.defaultTrialBudgetUsd));
                  toast.success("Budget saved");
                  reload();
                })
                .catch((err: unknown) =>
                  toast.error(
                    err instanceof Error ? err.message : "Budget save failed"
                  )
                )
                .finally(() => setBusy(false));
            }}
          >
            Save budget
          </Button>
          <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
            <Label htmlFor="admin-inference-user" className="text-xs">
              Complimentary credit (user id)
            </Label>
            <Input
              id="admin-inference-user"
              className="h-8 font-mono text-xs"
              value={complimentaryUserId}
              onChange={(e) => setComplimentaryUserId(e.target.value)}
              placeholder="uuid"
            />
          </div>
          <Input
            className="h-8 w-20"
            type="number"
            min={0.01}
            step={0.01}
            value={complimentaryBudget}
            onChange={(e) => setComplimentaryBudget(e.target.value)}
            aria-label="Complimentary budget USD"
          />
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              const userId = complimentaryUserId.trim();
              const budgetUsd = Number(complimentaryBudget);
              if (!userId) {
                toast.error("Enter a user id");
                return;
              }
              if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
                toast.error("Enter a positive USD budget");
                return;
              }
              setBusy(true);
              void createAdminGodModeInferenceGrant({ userId, budgetUsd })
                .then(() => {
                  toast.success(`Granted $${budgetUsd.toFixed(2)}`);
                  setComplimentaryUserId("");
                  reload();
                })
                .catch((err: unknown) =>
                  toast.error(
                    err instanceof Error ? err.message : "Grant failed"
                  )
                )
                .finally(() => setBusy(false));
            }}
          >
            Grant
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={probing || busy}
            onClick={() => void runProbe()}
          >
            {probing ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwIcon data-icon="inline-start" />
            )}
            Probe connected
          </Button>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader className="gap-1">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 text-left"
            onClick={() => setShowGrants((v) => !v)}
          >
            <CardTitle className="text-sm">
              Grants ({grants.length} active)
            </CardTitle>
            <ChevronDownIcon
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                showGrants && "rotate-180"
              )}
            />
          </button>
          <CardDescription className="text-xs">
            Revoke stops managed Auto spend for that subject. Revoke all clears
            every active grant on this instance.
          </CardDescription>
          <CardAction>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy || grants.length === 0}
              onClick={() => void revokeAll()}
            >
              Revoke all
            </Button>
          </CardAction>
        </CardHeader>
        {showGrants ? (
          <CardContent>
            {grants.length === 0 ? (
              <p className="text-xs text-muted-foreground">No active grants.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Subject</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead className="text-right">Left</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {grants.map((g) => (
                      <TableRow key={g.id}>
                        <TableCell className="max-w-[12rem] truncate font-mono text-[10px]">
                          {g.user_id
                            ? `user:${g.user_id.slice(0, 8)}…`
                            : g.subject_key}
                        </TableCell>
                        <TableCell className="text-xs">{g.kind}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {g.remaining_usd == null
                            ? "∞"
                            : `$${g.remaining_usd.toFixed(3)}`}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              setBusy(true);
                              void revokeAdminGodModeInferenceGrant(g.id)
                                .then(() => {
                                  toast.success("Grant revoked");
                                  reload();
                                })
                                .catch((err: unknown) =>
                                  toast.error(
                                    err instanceof Error
                                      ? err.message
                                      : "Revoke failed"
                                  )
                                )
                                .finally(() => setBusy(false));
                            }}
                          >
                            Revoke
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        ) : null}
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-sm">Providers</CardTitle>
          <CardDescription className="text-xs">
            Admin supply keys. Probe hits live{" "}
            <code className="text-[10px]">/models</code>
            ; model details live in the Models table below.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Provider</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Key</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {providerRows.map((p) => {
                const st = statusFor(cfg, p.id);
                const draft = drafts[p.id] ?? "";
                const probe = probes[p.id];
                const isLocal = p.auth === "local";
                return (
                  <TableRow key={p.id}>
                    <TableCell className="align-top">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium">{p.label}</span>
                        {p.note ? (
                          <p className="text-[10px] text-muted-foreground">
                            {p.note}
                          </p>
                        ) : null}
                        {p.signupUrl ? (
                          <a
                            href={p.signupUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] text-primary underline-offset-2 hover:underline"
                          >
                            Signup
                            <ExternalLinkIcon className="size-2.5" />
                          </a>
                        ) : null}
                        {probe ? (
                          <button
                            type="button"
                            className="text-left text-[10px] text-muted-foreground underline-offset-2 hover:underline"
                            onClick={() =>
                              setExpandedProbe((cur) =>
                                cur === p.id ? null : p.id
                              )
                            }
                          >
                            {probe.ok
                              ? `Live probe ${probe.models.length} · ${probe.latencyMs}ms`
                              : `Probe failed · ${probe.error ?? "error"}`}
                          </button>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge
                        variant={st.connected ? "default" : "secondary"}
                        className="text-[10px]"
                      >
                        {st.connected
                          ? st.source === "env"
                            ? "env"
                            : "ok"
                          : "—"}
                      </Badge>
                      {st.masked ? (
                        <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                          {st.masked}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="align-top">
                      {isLocal ? (
                        <p className="text-xs text-muted-foreground">
                          LLAMA_EXTERNAL attach (no key)
                        </p>
                      ) : (
                        <Input
                          className="h-8 min-w-[10rem] font-mono text-xs"
                          type="password"
                          autoComplete="off"
                          placeholder={
                            st.connected
                              ? "•••• keep"
                              : p.id === "cloudflare"
                                ? "accountId:apiToken"
                                : "API key"
                          }
                          value={draft}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [p.id]: e.target.value,
                            }))
                          }
                        />
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap justify-end gap-1">
                        {!isLocal ? (
                          <>
                            <Button
                              size="sm"
                              disabled={busy || !draft.trim()}
                              onClick={() => void saveProvider(p.id)}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={
                                busy ||
                                !st.connected ||
                                st.source === "env"
                              }
                              onClick={() => void clearProvider(p.id)}
                            >
                              Clear
                            </Button>
                          </>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={probing || (!st.connected && !isLocal)}
                          onClick={() => void runProbe(p.id)}
                        >
                          Probe
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader className="gap-2">
          <CardTitle className="text-sm">Models</CardTitle>
          <CardDescription className="text-xs">
            Probe lists{" "}
            <code className="text-[10px]">/models</code>, then accept-pings free
            models on Admin keys. models.dev fills context, pricing, and
            capability columns. Sync refreshes enrichment without calling
            providers.
          </CardDescription>
          <CardAction className="flex flex-wrap items-center gap-2">
            {lastAccept ? (
              <>
                <Badge variant="default" className="text-[10px]">
                  Accept ok {lastAccept.okCount}
                </Badge>
                <Badge
                  variant={lastAccept.failCount > 0 ? "destructive" : "outline"}
                  className="text-[10px]"
                >
                  Accept fail {lastAccept.failCount}
                </Badge>
              </>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              disabled={syncingCatalog || probing}
              onClick={() => void runCatalogSync()}
            >
              {syncingCatalog ? <Spinner /> : null}
              Sync catalog
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-[10rem] flex-col gap-1">
              <Label className="text-[10px] text-muted-foreground">
                Provider
              </Label>
              <select
                className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs"
                value={modelFilterProvider}
                onChange={(e) => setModelFilterProvider(e.target.value)}
              >
                <option value="">All</option>
                {providerRows.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
              <Label className="text-[10px] text-muted-foreground">
                Search
              </Label>
              <Input
                className="h-8 text-xs"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Model id or label"
              />
            </div>
            <label className="flex items-center gap-2 pb-1 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={modelFilterFreeOnly}
                onChange={(e) => setModelFilterFreeOnly(e.target.checked)}
              />
              Free only
            </label>
          </div>
          {filteredCatalogRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {catalogRows.length === 0
                ? "Probe connected providers to populate the catalog."
                : "No models match these filters."}
            </p>
          ) : (
            <div className="max-h-[28rem] overflow-auto">
              {/* Raw table: shadcn Table wraps overflow-x-auto, which breaks sticky thead. */}
              <table className="w-full caption-bottom text-sm">
                <TableHeader className="[&_tr]:border-b-0 [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-card [&_th]:shadow-[inset_0_-1px_0_0_var(--border)]">
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Provider</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead>Free</TableHead>
                    <TableHead>Accept</TableHead>
                    <TableHead className="text-right">Context</TableHead>
                    <TableHead className="text-right">Max out</TableHead>
                    <TableHead>Tools</TableHead>
                    <TableHead>Reasoning</TableHead>
                    <TableHead className="text-right">$/M in</TableHead>
                    <TableHead className="text-right">$/M out</TableHead>
                    <TableHead className="text-right">RPM</TableHead>
                    <TableHead className="text-right">TPM rem</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Probed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCatalogRows.map((r) => {
                    const accept = acceptByModel.get(
                      `${r.providerId}:${r.modelId}`
                    );
                    return (
                    <TableRow key={`${r.providerId}:${r.modelId}`}>
                      <TableCell className="text-xs">{r.providerLabel}</TableCell>
                      <TableCell className="max-w-[14rem]">
                        <div className="truncate font-mono text-[11px]" title={r.modelId}>
                          {r.modelId}
                        </div>
                        {r.docUrl ? (
                          <a
                            href={r.docUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10px] text-primary underline-offset-2 hover:underline"
                          >
                            Docs
                            <ExternalLinkIcon className="size-2.5" />
                          </a>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {r.free === true ? (
                          <Badge variant="default" className="text-[10px]">
                            free
                          </Badge>
                        ) : r.free === false ? (
                          <span className="text-[10px] text-muted-foreground">
                            paid
                          </span>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {accept ? (
                          <Badge
                            variant={accept.ok ? "default" : "destructive"}
                            className="text-[10px]"
                            title={
                              accept.error
                                ? `${accept.error} · ${accept.latencyMs}ms`
                                : `${accept.latencyMs}ms`
                            }
                          >
                            {accept.ok ? "pass" : "fail"}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.context ?? "—"}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.maxOutput ?? "—"}
                      </TableCell>
                      <TableCell className="text-[11px]">
                        {r.toolCall === true
                          ? "yes"
                          : r.toolCall === false
                            ? "no"
                            : "—"}
                      </TableCell>
                      <TableCell className="text-[11px]">
                        {r.reasoning === true
                          ? "yes"
                          : r.reasoning === false
                            ? "no"
                            : "—"}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.costInputPerMillion != null
                          ? r.costInputPerMillion
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.costOutputPerMillion != null
                          ? r.costOutputPerMillion
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.rpmLimit != null
                          ? `${r.rpmRemaining ?? "—"}/${r.rpmLimit}`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right text-[11px] tabular-nums">
                        {r.tpmRemaining ?? "—"}
                      </TableCell>
                      <TableCell className="text-[10px] text-muted-foreground">
                        {r.source}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[10px] text-muted-foreground">
                        {r.probedAt.slice(0, 19).replace("T", " ")}
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {activeProbe ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle className="text-sm">
              Probe · {activeProbe.label}
            </CardTitle>
            <CardDescription className="text-xs font-mono">
              {activeProbe.modelsUrl} · {activeProbe.latencyMs}ms ·{" "}
              {activeProbe.probedAt}
            </CardDescription>
            <CardAction>
              <Badge variant={activeProbe.ok ? "default" : "destructive"}>
                {activeProbe.ok ? "OK" : "Failed"}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {!activeProbe.ok ? (
              <p className="text-sm text-destructive">
                {activeProbe.error ?? "Probe failed"}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              {activeProbe.rateLimits.limitRequests != null ? (
                <span>
                  RPM limit {activeProbe.rateLimits.limitRequests}
                  {activeProbe.rateLimits.remainingRequests != null
                    ? ` · rem ${activeProbe.rateLimits.remainingRequests}`
                    : ""}
                </span>
              ) : null}
              {activeProbe.rateLimits.limitTokens != null ? (
                <span>
                  TPM limit {activeProbe.rateLimits.limitTokens}
                  {activeProbe.rateLimits.remainingTokens != null
                    ? ` · rem ${activeProbe.rateLimits.remainingTokens}`
                    : ""}
                </span>
              ) : null}
              {Object.keys(activeProbe.rateLimits.raw).length === 0 ? (
                <span>No rate-limit headers returned on /models</span>
              ) : null}
            </div>
            {activeProbe.models.length > 0 ? (
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Model</TableHead>
                      <TableHead>Caps</TableHead>
                      <TableHead className="text-right">Ctx</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeProbe.models.slice(0, 80).map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="font-mono text-[11px]">
                          {m.id}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {m.capabilities.join(", ") || "—"}
                        </TableCell>
                        <TableCell className="text-right text-[11px] tabular-nums">
                          {m.contextLength ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : activeProbe.ok ? (
              <p className="text-xs text-muted-foreground">
                No chat models in /models response.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-sm">Auto router</CardTitle>
          <CardDescription className="text-xs">
            Systems‑1 (EmbeddingGemma) picks band, knobs, and rosterFit.
            Sync roster after Probe so free models rotate without hand edits.
          </CardDescription>
          <CardAction className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void syncAdminAutoRouterFromCatalog()
                  .then((res) => {
                    setAutoRouter(res.autoRouter);
                    toast.success(
                      `Roster sync +${res.sync.added} ~${res.sync.updated} (proposed ${res.sync.proposed})`
                    );
                  })
                  .catch((err: unknown) =>
                    toast.error(
                      err instanceof Error ? err.message : "Sync failed"
                    )
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Sync roster from catalog
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void resetAdminAutoRouterRoster()
                  .then((snap) => {
                    setAutoRouter(snap);
                    toast.success("Roster reset");
                  })
                  .catch((err: unknown) =>
                    toast.error(
                      err instanceof Error ? err.message : "Reset failed"
                    )
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Reset roster
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!autoRouter ? (
            <p className="text-xs text-muted-foreground">
              Auto router snapshot unavailable.
            </p>
          ) : (
            <>
              <p className="font-mono text-[11px] text-muted-foreground">
                {autoRouter.available.length === 0
                  ? "No supply keys match the roster yet."
                  : autoRouter.available
                      .map((e) => `${e.band}:${e.provider}/${e.model}`)
                      .join(" · ")}
              </p>
              {autoRouter.quotas.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Provider</TableHead>
                        <TableHead className="text-right">Day</TableHead>
                        <TableHead className="text-right">TPM win</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {autoRouter.quotas.map((q) => (
                        <TableRow key={q.provider}>
                          <TableCell className="font-mono text-[11px]">
                            {q.provider}
                          </TableCell>
                          <TableCell className="text-right text-[11px] tabular-nums">
                            {q.requests}
                          </TableCell>
                          <TableCell className="text-right text-[11px] tabular-nums">
                            {q.tpmWindow ?? 0}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                q.exhausted ? "destructive" : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {q.exhausted ? "Exhausted" : "OK"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}
              {autoRouter.decisions.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium">Recent Systems‑1 decisions</p>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>Pick</TableHead>
                          <TableHead>Band / knobs</TableHead>
                          <TableHead>Systems‑1</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {autoRouter.decisions.slice(0, 12).map((d) => {
                          const s1 = d.systemOne;
                          const fit = s1?.rosterFitTop
                            ?.slice(0, 3)
                            .map(
                              (r) => `${r.id}(${r.score.toFixed(2)})`
                            )
                            .join(" ");
                          return (
                            <TableRow key={`${d.at}-${d.chosenRosterId ?? "none"}`}>
                              <TableCell className="whitespace-nowrap font-mono text-[10px] text-muted-foreground">
                                {d.at.slice(0, 19).replace("T", " ")}
                              </TableCell>
                              <TableCell className="font-mono text-[11px]">
                                {d.chosenProvider && d.chosenModel
                                  ? `${d.chosenProvider}/${d.chosenModel}`
                                  : d.error ?? "—"}
                                {d.source ? (
                                  <span className="ml-1 text-muted-foreground">
                                    · {d.source}
                                  </span>
                                ) : null}
                              </TableCell>
                              <TableCell className="text-[11px]">
                                {d.band}
                                {d.enableThinking != null
                                  ? ` · think ${d.enableThinking ? "on" : "off"}`
                                  : ""}
                                {d.toolSet
                                  ? ` · set ${d.toolSet}`
                                  : d.toolPolicy
                                    ? ` · tools ${d.toolPolicy}`
                                    : ""}
                              </TableCell>
                              <TableCell className="max-w-[280px] font-mono text-[10px] text-muted-foreground">
                                {s1?.band
                                  ? `band ${s1.band.choice}@${s1.band.confidence.toFixed(2)}`
                                  : "—"}
                                {s1?.thinking
                                  ? ` · think ${s1.thinking.choice}`
                                  : ""}
                                {s1?.toolSet
                                  ? ` · set ${s1.toolSet.choice}`
                                  : s1?.toolPolicy
                                    ? ` · ${s1.toolPolicy.choice}`
                                    : ""}
                                {fit ? (
                                  <div className="truncate" title={fit}>
                                    fit {fit}
                                  </div>
                                ) : null}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

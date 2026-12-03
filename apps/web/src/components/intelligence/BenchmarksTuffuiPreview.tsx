import { ArrowLeftIcon, ChartBarIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/action-button";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { Shell, ShellHeader, Panel } from "@/components/ui/surface";
import { StatGrid, type Stat } from "@/components/ui/stat-grid";
import { StatusPill } from "@/components/ui/status-pill";

export type ModelRow = {
  id: string;
  rank: number;
  model: string;
  provider: string;
  avg: number;
  pass: number;
  latency: number;
};

export const PREVIEW_STATS: Stat[] = [
  {
    id: "free",
    label: "Free baseline",
    value: "69",
    hint: "suite-fit free models",
    trend: [41, 45, 49, 54, 58, 63, 69],
    goal: { ratio: 1, label: "Catalog" },
  },
  {
    id: "scores",
    label: "Scores logged",
    value: "250",
    delta: 18,
    hint: "Avg 0.26 across skills",
    trend: [120, 140, 165, 190, 210, 230, 250],
  },
  {
    id: "pass",
    label: "Pass rate",
    value: "26%",
    delta: -4,
    higherIsBetter: true,
    hint: "66 ok · 184 fail",
    trend: [34, 32, 31, 29, 28, 27, 26],
    goal: { ratio: 0.26, label: "Target 50%" },
  },
  {
    id: "latency",
    label: "Median latency",
    value: "0.9s",
    delta: -12,
    higherIsBetter: false,
    hint: "Across measured dogfood turns",
    trend: [1.4, 1.3, 1.2, 1.1, 1.0, 0.95, 0.9],
  },
];

export const PREVIEW_ROWS: ModelRow[] = [
  { id: "gemma", rank: 1, model: "gemma", provider: "local", avg: 1, pass: 100, latency: 0 },
  { id: "gemma-4-tools", rank: 2, model: "gemma-4", provider: "local", avg: 1, pass: 100, latency: 62.8 },
  { id: "free-router", rank: 3, model: "free", provider: "openrouter", avg: 1, pass: 100, latency: 1.8 },
  { id: "step-5", rank: 4, model: "step-5-preview", provider: "nvidia_nim", avg: 0.95, pass: 95, latency: 36.4 },
  { id: "gemma-hard", rank: 5, model: "gemma-4", provider: "local", avg: 0.88, pass: 88, latency: 242.4 },
  { id: "laguna", rank: 6, model: "laguna-xs-2.1", provider: "nvidia_nim", avg: 0.67, pass: 67, latency: 9.9 },
  { id: "nemotron", rank: 7, model: "nemotron-3-ultra", provider: "nvidia_nim", avg: 0.67, pass: 67, latency: 8.7 },
  { id: "nemotron-light", rank: 8, model: "nemotron-3.5-lightning", provider: "nvidia_nim", avg: 0.67, pass: 67, latency: 3.4 },
];

const COLUMNS: DataColumn<ModelRow>[] = [
  { key: "rank", label: "#", align: "right", width: "2.5rem", sortable: true },
  { key: "model", label: "Model", sortable: true },
  { key: "provider", label: "Provider", sortable: true, priority: 2 },
  {
    key: "avg",
    label: "Avg",
    align: "right",
    sortable: true,
    format: (value) => Number(value).toFixed(2),
  },
  {
    key: "pass",
    label: "Pass",
    align: "right",
    sortable: true,
    format: (value) => {
      const pass = Number(value);
      return (
        <StatusPill
          size="sm"
          tone={pass >= 90 ? "positive" : pass >= 60 ? "warning" : "negative"}
        >
          {pass}%
        </StatusPill>
      );
    },
  },
  {
    key: "latency",
    label: "Latency",
    align: "right",
    sortable: true,
    priority: 2,
    format: (value) => `${Number(value).toFixed(1)}s`,
  },
];

export function BenchmarksTuffuiPreview({ onExit }: { onExit: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <ChartBarIcon weight="fill" className="size-4 text-brand" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-medium">
              Benchmarks · TUFFUI prototype
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              Static representative data, not wired to the live dogfood store.
            </p>
          </div>
        </div>
        <Button variant="secondary" icon={ArrowLeftIcon} onClick={onExit}>
          Back to AI Elements
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex flex-col gap-4 p-3">
          <StatGrid
            data={PREVIEW_STATS}
            title="Intelligence · GodMode Inference benchmarks"
            subtitle="Same data shape as the live panel, rendered with TUFFUI Surface and StatGrid."
          />
          <DataTable
            data={PREVIEW_ROWS}
            columns={COLUMNS}
            title="Overall board"
            subtitle="Average score across skills measured for each roster id."
            pageSize={6}
            searchable
          />
          <Shell>
            <ShellHeader
              icon={ChartBarIcon}
              title="Prototype notes"
              subtitle="What this branch is testing"
            />
            <Panel className="flex flex-col gap-2 p-4 text-xs text-muted-foreground">
              <p>
                TUFFUI adds <code>motion</code>, <code>@phosphor-icons/react</code>,
                and its own surface tokens. Those are acceptable only if the visual
                and interaction gain is large enough.
              </p>
              <p>
                The live panel still owns data loading, filtering, and bench runs.
                This preview only swaps the presentation layer for the summary and
                leaderboard.
              </p>
            </Panel>
          </Shell>
        </div>
      </div>
    </div>
  );
}

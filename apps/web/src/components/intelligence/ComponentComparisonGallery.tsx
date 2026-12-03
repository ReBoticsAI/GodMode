import {
  CheckCircleIcon,
  InboxIcon,
} from "lucide-react";
import { Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import {
  Message,
  MessageContent,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatGrid } from "@/components/ui/stat-grid";
import { StatusPill } from "@/components/ui/status-pill";
import { StreamingMessage } from "@/components/ui/streaming-message";
import { TextArea, TextField } from "@/components/ui/text-field";
import { ToolCallBlock } from "@/components/ui/tool-call-block";
import { CodeBlock as TuffCodeBlock } from "@/components/tuffui/code-block";
import { PREVIEW_STATS } from "./BenchmarksTuffuiPreview";

const SAMPLE_TEXT =
  "GodMode Cloud hosts the workspace and supplies the models. One subscription covers both, so you are not running either on this machine.";

const SAMPLE_CODE = `export async function run(input: string) {
  const res = await fetch("/api/run", {
    method: "POST",
    body: JSON.stringify({ input }),
  });
  return res.json();
}`;

type RunRow = {
  id: string;
  run: string;
  model: string;
  score: number;
};

const RUN_ROWS: RunRow[] = [
  { id: "1", run: "guide.intent", model: "gemma-4", score: 1 },
  { id: "2", run: "browser.light", model: "free", score: 0.82 },
  { id: "3", run: "vault.secure", model: "step-5-preview", score: 0.67 },
];

const RUN_COLUMNS: DataColumn<RunRow>[] = [
  { key: "run", label: "Run", sortable: true },
  { key: "model", label: "Model", sortable: true },
  {
    key: "score",
    label: "Score",
    align: "right",
    sortable: true,
    format: (value) => Number(value).toFixed(2),
  },
];

function Pair({
  title,
  note,
  ai,
  tuffui,
}: {
  title: string;
  note: string;
  ai: React.ReactNode;
  tuffui: React.ReactNode;
}) {
  return (
    <section className="border-b py-6 last:border-b-0">
      <div className="mb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border bg-muted/20 p-4">
          <div className="mb-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            AI Elements
          </div>
          <div className="min-w-0">{ai}</div>
        </div>
        <div className="min-w-0 rounded-xl border bg-muted/20 p-4">
          <div className="mb-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            TUFFUI
          </div>
          <div className="min-w-0">{tuffui}</div>
        </div>
      </div>
    </section>
  );
}

export function ComponentComparisonGallery() {
  return (
    <div className="fixed inset-0 z-[100] overflow-auto bg-background">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">
              AI Elements vs TUFFUI: 10 component pairs
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Same sample content in both columns. Left is the current AI
              Elements and shadcn vocabulary. Right is the TUFFUI prototype.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => document.documentElement.classList.toggle("dark")}
            >
              Toggle theme
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.history.back()}>
              Back
            </Button>
          </div>
        </header>

        <Pair
          title="1. Assistant message"
          note="Same answer text, different bubble, type scale, and action treatment."
          ai={
            <Message>
              <MessageContent>
                <Bubble variant="muted">
                  <BubbleContent>{SAMPLE_TEXT}</BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          }
          tuffui={
            <StreamingMessage
              data={{ content: SAMPLE_TEXT, status: "done" }}
              model="Intelligence"
            />
          }
        />

        <Pair
          title="2. Tool call"
          note="Same tool name, args, status, and duration."
          ai={
            <Trace>
              <TraceLine>
                <TraceIcon>
                  <CheckCircleIcon className="size-3.5 text-emerald-500" />
                </TraceIcon>
                <TraceTitle>open_public_resource</TraceTitle>
                <TraceDescription>site:pricing · 0.0s</TraceDescription>
              </TraceLine>
            </Trace>
          }
          tuffui={
            <ToolCallBlock
              data={{
                id: "gallery-tool",
                name: "open_public_resource",
                args: { resourceId: "site:pricing" },
                status: "success",
                durationMs: 0,
                result: { ok: true },
              }}
              defaultOpen={false}
            />
          }
        />

        <Pair
          title="3. Code block"
          note="Same file, language, and code. Compare header, line numbers, and controls."
          ai={
            <CodeBlock>
              <CodeBlockHeader>
                <CodeBlockTitle>src/run.ts</CodeBlockTitle>
                <CodeBlockActions>
                  <CodeBlockCopyButton value={SAMPLE_CODE} />
                </CodeBlockActions>
              </CodeBlockHeader>
              <CodeBlockContent lineNumbers>{SAMPLE_CODE}</CodeBlockContent>
            </CodeBlock>
          }
          tuffui={
            <TuffCodeBlock
              data={{
                code: SAMPLE_CODE,
                language: "ts",
                filename: "src/run.ts",
              }}
              showLineNumbers
            />
          }
        />

        <Pair
          title="4. Status marker"
          note="Same success state. Compare weight, icon, and how much color is used."
          ai={
            <Marker>
              <MarkerIcon>
                <CheckCircleIcon className="size-4 text-emerald-500" />
              </MarkerIcon>
              <MarkerContent>Tool completed</MarkerContent>
            </Marker>
          }
          tuffui={<StatusPill tone="positive">Tool completed</StatusPill>}
        />

        <Pair
          title="5. Progress bar"
          note="Same 72 percent value, with a label and percentage."
          ai={
            <Progress value={72}>
              <ProgressLabel>Context used</ProgressLabel>
              <ProgressValue />
            </Progress>
          }
          tuffui={
            <ProgressBar
              value={72}
              max={100}
              label="Context used"
              valueText="72%"
            />
          }
        />

        <Pair
          title="6. Metric cards"
          note="Same two metrics. Compare density, number treatment, and card chrome."
          ai={
            <div className="grid gap-3 sm:grid-cols-2">
              {PREVIEW_STATS.slice(0, 2).map((stat) => (
                <Card key={stat.id} size="sm">
                  <CardHeader className="pb-1">
                    <CardDescription>{stat.label}</CardDescription>
                    <CardTitle className="text-2xl tabular-nums">
                      {stat.value}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-[11px] text-muted-foreground">
                    {stat.hint}
                  </CardContent>
                </Card>
              ))}
            </div>
          }
          tuffui={
            <StatGrid
              data={PREVIEW_STATS.slice(0, 2)}
              title="Run summary"
              sparklines={false}
            />
          }
        />

        <Pair
          title="7. Data table"
          note="Same three runs. Compare row height, header, sorting, and pagination."
          ai={
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Run</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead className="text-right">Score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {RUN_ROWS.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.run}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {row.model}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.score.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          }
          tuffui={
            <DataTable
              data={RUN_ROWS}
              columns={RUN_COLUMNS}
              title="Recent runs"
              searchable={false}
            />
          }
        />

        <Pair
          title="8. Text field"
          note="Same label and placeholder. Compare border, height, and focus treatment."
          ai={
            <div className="flex flex-col gap-1.5">
              <label className="text-[0.8125rem] font-medium" htmlFor="gallery-name">
                Agent name
              </label>
              <Input id="gallery-name" placeholder="Intelligence" />
            </div>
          }
          tuffui={
            <TextField label="Agent name" placeholder="Intelligence" />
          }
        />

        <Pair
          title="9. Text area"
          note="Same label, placeholder, and row count."
          ai={
            <div className="flex flex-col gap-1.5">
              <label className="text-[0.8125rem] font-medium" htmlFor="gallery-notes">
                Notes
              </label>
              <Textarea
                id="gallery-notes"
                placeholder="What should the agent change?"
                rows={3}
              />
            </div>
          }
          tuffui={
            <TextArea
              label="Notes"
              placeholder="What should the agent change?"
              rows={3}
            />
          }
        />

        <Pair
          title="10. Empty state"
          note="Same message and action. Compare icon tile, spacing, and button."
          ai={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>No runs yet</EmptyTitle>
                <EmptyDescription>
                  Start a benchmark to see scores and latency here.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size="sm">Run a bench</Button>
              </EmptyContent>
            </Empty>
          }
          tuffui={
            <EmptyState
              icon={Sparkle}
              title="No runs yet"
              description="Start a benchmark to see scores and latency here."
              action={{ label: "Run a bench", onClick: () => {} }}
            />
          }
        />
      </div>
    </div>
  );
}

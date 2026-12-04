import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  fetchAiHarnessComponents,
  fetchAiHarnessLibrary,
  type HarnessComponentSummary,
  type HarnessLibraryEntry,
} from "@/api";
import { useIntelligence, type KnowledgeSubTab } from "@/lib/intelligence-context";

const EDIT_PATH_LABEL: Record<HarnessComponentSummary["editPath"], string> = {
  direct_confirm: "Confirm apply",
  reflection_proposal: "Reflection propose",
  existing_tools: "Existing tools",
};

export function HarnessTab({ agentId = "intelligence" }: { agentId?: string }) {
  const { setKnowledgeSubTab } = useIntelligence();
  const [components, setComponents] = useState<HarnessComponentSummary[]>([]);
  const [library, setLibrary] = useState<HarnessLibraryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAiHarnessComponents(agentId)
      .then((r) => {
        if (!cancelled) {
          setComponents(r.components);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setComponents([]);
          setError(err instanceof Error ? err.message : String(err));
        }
      });
    fetchAiHarnessLibrary(agentId)
      .then((r) => {
        if (!cancelled) setLibrary(r.entries);
      })
      .catch(() => {
        if (!cancelled) setLibrary([]);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader>
          <CardTitle>Harness</CardTitle>
          <CardDescription>
            Eight editable harness components for this agent (Harness2-inspired).
            Edits load on the next chat turn through assemblePrompt, Reflection, or
            the plugin pipeline. Confirm/auto tool policy still applies.
            {agentId !== "intelligence" ? (
              <span className="mt-1 block text-xs">Agent: {agentId}</span>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : null}
          {components.map((c, index) => (
            <div key={c.id} className="flex flex-col gap-2">
              {index > 0 ? <Separator /> : null}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{c.label}</p>
                    <Badge variant="outline" className="text-[10px]">
                      {c.id}
                    </Badge>
                    <Badge
                      variant={c.editable ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {EDIT_PATH_LABEL[c.editPath]}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.description}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.readSummary}
                  </p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Loaded by: {c.loadedBy}
                  </p>
                  {c.codeOwnedNote ? (
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {c.codeOwnedNote}
                    </p>
                  ) : null}
                </div>
                {c.knowledgeSubTab ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setKnowledgeSubTab(c.knowledgeSubTab as KnowledgeSubTab)
                    }
                  >
                    Open
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {!error && components.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading harness map…</p>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Library</CardTitle>
          <CardDescription>
            Adopted INDEX entries and EXPERIENCE notes from Propose / Probe /
            Compose runs. The agent can search these before reinventing a fix.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {library.map((entry) => (
            <div key={entry.id} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[10px]">
                  {entry.category === "harness_index" ? "INDEX" : "EXPERIENCE"}
                </Badge>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(entry.updatedAt).toLocaleString()}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{entry.text}</p>
            </div>
          ))}
          {library.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No adopted harness edits yet.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

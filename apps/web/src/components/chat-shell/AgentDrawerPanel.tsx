import { useEffect, useState } from "react";
import { fetchAiAgent, type AiAgent } from "@/api";
import { productivityScopeForAgent } from "@/lib/focus-chrome";
import { AutomationsPanel } from "@/pages/Automations";
import { BenchmarksPanel } from "@/components/intelligence/BenchmarksPanel";
import { CalendarBoard } from "@/components/intelligence/calendar/CalendarBoard";
import { ProjectsBoard } from "@/components/intelligence/projects/ProjectsBoard";
import { KnowledgePanel } from "@/pages/intelligence-flow/KnowledgePanel";
import { AgentProfilePanel } from "@/pages/intelligence-flow/AgentProfilePanel";
import { AgentsOrgChart } from "@/pages/intelligence-flow/AgentsOrgChart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type AgentDrawerSection =
  | "tasks"
  | "calendar"
  | "workflows"
  | "hooks"
  | "schedules"
  | "events"
  | "benchmarks"
  | "knowledge"
  | "graph"
  | "profile";

const SECTIONS: Array<{ id: AgentDrawerSection; label: string }> = [
  { id: "tasks", label: "Tasks" },
  { id: "calendar", label: "Calendar" },
  { id: "workflows", label: "Workflows" },
  { id: "hooks", label: "Hooks" },
  { id: "schedules", label: "Schedules" },
  { id: "events", label: "Events" },
  { id: "benchmarks", label: "Benchmarks" },
  { id: "knowledge", label: "Knowledge" },
  { id: "graph", label: "Graph" },
  { id: "profile", label: "Profile" },
];

function AgentProfileLoader({ agentId }: { agentId: string }) {
  const [agent, setAgent] = useState<AiAgent | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAiAgent(agentId)
      .then((next) => {
        if (!cancelled) setAgent(next);
      })
      .catch(() => {
        if (!cancelled) setAgent(null);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  if (!agent) {
    return (
      <p className="p-4 text-sm text-muted-foreground">Loading agent profile…</p>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <AgentProfilePanel agent={agent} onSaved={setAgent} />
    </div>
  );
}

/**
 * Agent-owned surfaces in the unified drawer. Every surface receives the
 * selected agent explicitly so it does not depend on the chat panel's active
 * agent while the drawer is open. Digital You is the exception for Tasks and
 * Calendar because the persona shares the signed-in user's productivity store.
 */
export function AgentDrawerPanel({ agentId }: { agentId: string }) {
  const [section, setSection] = useState<AgentDrawerSection>("tasks");
  const productivityScope = productivityScopeForAgent(agentId);

  return (
    <Tabs
      value={section}
      onValueChange={(value) => setSection(value as AgentDrawerSection)}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <TabsList
        variant="line"
        className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {SECTIONS.map((item) => (
          <TabsTrigger key={item.id} value={item.id} className="text-xs">
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent
        value="tasks"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <ProjectsBoard scope={productivityScope} />
      </TabsContent>
      <TabsContent
        value="calendar"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <CalendarBoard scope={productivityScope} />
      </TabsContent>
      <TabsContent
        value="workflows"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AutomationsPanel agentId={agentId} initialTab="workflows" />
      </TabsContent>
      <TabsContent
        value="hooks"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AutomationsPanel agentId={agentId} initialTab="hooks" />
      </TabsContent>
      <TabsContent
        value="schedules"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AutomationsPanel agentId={agentId} initialTab="schedules" />
      </TabsContent>
      <TabsContent
        value="events"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AutomationsPanel agentId={agentId} showEvents initialTab="events" />
      </TabsContent>
      <TabsContent
        value="benchmarks"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <BenchmarksPanel agentId={agentId} />
        </div>
      </TabsContent>
      <TabsContent
        value="knowledge"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <KnowledgePanel agentId={agentId} />
      </TabsContent>
      <TabsContent
        value="graph"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AgentsOrgChart embedded focusAgentId={agentId} />
      </TabsContent>
      <TabsContent
        value="profile"
        className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <AgentProfileLoader agentId={agentId} />
      </TabsContent>
    </Tabs>
  );
}

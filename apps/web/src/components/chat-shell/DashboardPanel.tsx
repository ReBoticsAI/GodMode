import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRightIcon,
  BotIcon,
  CalendarDaysIcon,
  CheckSquareIcon,
  MessageSquareIcon,
  RefreshCwIcon,
  SparklesIcon,
  WorkflowIcon,
} from "lucide-react";
import {
  fetchActiveAgents,
  fetchAiAgents,
  fetchAiChats,
  fetchAiWorkflows,
  fetchNotifications,
  fetchUserCalendarEvents,
  fetchUserProjects,
  fetchWorkflowRuns,
  type AiCalendarEvent,
  type AiChat,
  type AiProjectRow,
  type AiWorkflowRun,
  type AppNotification,
} from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useIntelligence } from "@/lib/intelligence-context";
import { homeLabelFromUser } from "@/components/intelligence/ChatDirectorySidebar";
import { useTenant } from "@/lib/tenant-context";
import { useStructure } from "@/lib/structure-context";
import {
  buildShellResourceGroups,
  findDashboardNode,
  shellResourceLabel,
} from "@/lib/shell-resources";
import { iconByName } from "@/lib/icon-lookup";
import { cn } from "@/lib/utils";

interface DashboardData {
  boards: AiProjectRow[];
  taskTitles: string[];
  events: AiCalendarEvent[];
  notifications: AppNotification[];
  agents: string[];
  activeAgents: string[];
  workflows: number;
  runs: AiWorkflowRun[];
  chats: AiChat[];
}

const EMPTY_DATA: DashboardData = {
  boards: [],
  taskTitles: [],
  events: [],
  notifications: [],
  agents: [],
  activeAgents: [],
  workflows: 0,
  runs: [],
  chats: [],
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function when(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value.includes("Z") ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function DashboardCard({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-2 py-3">
      <CardHeader className="flex flex-row items-center gap-2 px-3 pb-0">
        <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
        <CardTitle className="min-w-0 flex-1 text-sm">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="px-3 pt-0 text-xs">{children}</CardContent>
    </Card>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="py-1 text-muted-foreground">{children}</p>;
}

/**
 * Signed-in landing surface. Every card is backed by the owner's real product
 * data rather than a static marketing summary.
 */
export function DashboardPanel({
  onOpenResource,
  onSelectAgent,
}: {
  onOpenResource: (nodeId: string) => void;
  onSelectAgent: (agentId: string) => void;
}) {
  const { user } = useTenant();
  const { nodes } = useStructure();
  const { setChatTarget } = useIntelligence();
  const [data, setData] = useState<DashboardData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const label = homeLabelFromUser(user);
  const personaAgentId = user?.id ? `user-${user.id}` : null;

  const load = useCallback(async () => {
    setLoading(true);
    const now = new Date();
    const range = {
      from: now.toISOString(),
      to: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const [projects, calendar, notifications, agents, active, workflows, runsA, runsB, chats] =
      await Promise.allSettled([
        fetchUserProjects(user?.id),
        fetchUserCalendarEvents(range, user?.id),
        fetchNotifications({ limit: 8 }),
        fetchAiAgents(),
        fetchActiveAgents(),
        fetchAiWorkflows(personaAgentId ?? "intelligence"),
        fetchWorkflowRuns({ status: "running" }),
        fetchWorkflowRuns({ status: "awaiting_input" }),
        fetchAiChats(personaAgentId ? { agentId: personaAgentId } : undefined),
      ]);
    const settled = <T,>(result: PromiseSettledResult<T>, fallback: T): T =>
      result.status === "fulfilled" ? result.value : fallback;

    const projectResult = settled(projects, {
      projects: [],
      cards: [],
      columns: [],
      role: "viewer" as const,
      ownerUserId: user?.id ?? "",
    });
    const runs = [
      ...settled(runsA, { runs: [] }).runs,
      ...settled(runsB, { runs: [] }).runs,
    ];

    setData({
      boards: projectResult.projects.filter((b) => b.archived_at == null).slice(0, 5),
      taskTitles: projectResult.cards
        .filter((card) => card.due_at != null || card.status === "working")
        .slice(0, 5)
        .map((card) => card.title),
      events: settled(calendar, {
        events: [],
        role: "viewer" as const,
        ownerUserId: user?.id ?? "",
      }).events.slice(0, 5),
      notifications: settled(notifications, {
        notifications: [],
        unreadCount: 0,
      }).notifications,
      agents: settled(agents, { agents: [] }).agents
        .filter((agent) => !agent.isTemplate && agent.enabled)
        .slice(0, 8)
        .map((agent) => agent.name),
      activeAgents: settled(active, { activeAgentIds: [] }).activeAgentIds,
      workflows: settled(workflows, { workflows: [] }).workflows.filter((w) => w.enabled === 1).length,
      runs,
      chats: settled(chats, []).slice(0, 5),
    });
    setLoading(false);
  }, [personaAgentId, user?.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const groups = useMemo(
    () => buildShellResourceGroups(nodes, { homeLabel: label, isAdmin: Boolean(user?.isAdmin) }),
    [label, nodes, user?.isAdmin]
  );
  const dashboardNode = useMemo(() => findDashboardNode(nodes), [nodes]);
  const quickLinks = useMemo(
    () =>
      groups
        .flatMap((group) =>
          group.key === "person" || group.key === "platform"
            ? group.nodes.filter((node) => node.id !== dashboardNode?.id)
            : []
        )
        .slice(0, 8),
    [dashboardNode?.id, groups]
  );

  const openPersona = () => {
    if (!personaAgentId) return;
    setChatTarget({ kind: "agent", agentId: personaAgentId });
    onSelectAgent(personaAgentId);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <SparklesIcon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{greeting()},</p>
          <h2 className="truncate text-lg font-semibold">{label}</h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Refresh dashboard"
          onClick={() => setRefreshKey((key) => key + 1)}
        >
          <RefreshCwIcon className={cn(loading && "animate-spin")} />
        </Button>
      </div>

      <Card className="gap-2 border-primary/20 bg-primary/5 py-3">
        <CardHeader className="px-3 pb-0">
          <CardTitle className="flex items-center gap-2 text-sm">
            <BotIcon className="size-4" />
            Digital {label}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 px-3 pt-0 text-xs">
          <span className="min-w-0 flex-1 text-muted-foreground">
            Your personal agent is ready for chat, tasks, and local work.
          </span>
          <Button type="button" size="sm" onClick={openPersona}>
            Open chat
          </Button>
        </CardContent>
      </Card>

      {quickLinks.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {quickLinks.map((node) => {
            const Icon = iconByName(node.icon);
            return (
              <Button
                key={node.id}
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => onOpenResource(node.id)}
              >
                <Icon className="size-3.5" />
                {shellResourceLabel(node, label)}
              </Button>
            );
          })}
        </div>
      ) : null}

      <Separator />

      <DashboardCard
        title="Tasks"
        icon={<CheckSquareIcon />}
        action={<Badge variant="secondary">{data.boards.length}</Badge>}
      >
        {data.taskTitles.length === 0 ? (
          <EmptyLine>No due or active cards.</EmptyLine>
        ) : (
          <ul className="space-y-1">
            {data.taskTitles.map((title) => (
              <li key={title} className="truncate">
                {title}
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard
        title="Calendar"
        icon={<CalendarDaysIcon />}
        action={<Badge variant="secondary">{data.events.length}</Badge>}
      >
        {data.events.length === 0 ? (
          <EmptyLine>Nothing scheduled in the next 14 days.</EmptyLine>
        ) : (
          <ul className="space-y-1">
            {data.events.map((event) => (
              <li key={event.id} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground">
                  {when(event.start_at)}
                </span>
                <span className="min-w-0 truncate">{event.title}</span>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard
        title="Automations"
        icon={<WorkflowIcon />}
        action={<Badge variant="secondary">{data.workflows}</Badge>}
      >
        {data.runs.length === 0 ? (
          <EmptyLine>No running or awaiting-input workflow runs.</EmptyLine>
        ) : (
          <ul className="space-y-1">
            {data.runs.slice(0, 5).map((run) => (
              <li key={run.id} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground">{run.status}</span>
                <span className="min-w-0 truncate">
                  {run.workflow_name ?? run.workflow_id}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard
        title="Recent chats"
        icon={<MessageSquareIcon />}
        action={<Badge variant="secondary">{data.chats.length}</Badge>}
      >
        {data.chats.length === 0 ? (
          <EmptyLine>No chats with Digital {label} yet.</EmptyLine>
        ) : (
          <ul className="space-y-1">
            {data.chats.map((chat) => (
              <li key={chat.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{chat.title || "Untitled chat"}</span>
                <span className="shrink-0 text-muted-foreground">
                  {when(chat.updated_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard
        title="Agents"
        icon={<BotIcon />}
        action={<Badge variant="secondary">{data.agents.length}</Badge>}
      >
        {data.agents.length === 0 ? (
          <EmptyLine>No specialized agents yet.</EmptyLine>
        ) : (
          <div className="flex flex-wrap gap-1">
            {data.agents.map((name) => (
              <Badge
                key={name}
                variant={data.activeAgents.includes(name) ? "default" : "secondary"}
              >
                {name}
              </Badge>
            ))}
          </div>
        )}
      </DashboardCard>

      <DashboardCard
        title="Notifications"
        icon={<ArrowUpRightIcon />}
        action={
          <Badge variant="secondary">
            {data.notifications.filter((n) => !n.read_at).length}
          </Badge>
        }
      >
        {data.notifications.length === 0 ? (
          <EmptyLine>No notifications.</EmptyLine>
        ) : (
          <ul className="space-y-1">
            {data.notifications.slice(0, 4).map((notification) => (
              <li key={notification.id} className="truncate">
                {notification.title || notification.body || notification.category}
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>
    </div>
  );
}

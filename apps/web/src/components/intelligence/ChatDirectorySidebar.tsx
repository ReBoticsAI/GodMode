import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  BotIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CornerDownRightIcon,
  FileTextIcon,
  HashIcon,
  HomeIcon,
  InfoIcon,
  PackageIcon,
  PlusIcon,
  SearchIcon,
  StoreIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  createDmConversation,
  fetchAiArtifact,
  fetchAiArtifacts,
  fetchInstalledCatalog,
  fetchNotifications,
  fetchTenantMembers,
  lookupUserByEmail,
  type AiArtifact,
  type DmConversation,
  type PublicChannelRow,
  type PublicChatEntitlement,
} from "@/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  useOptionalChatShellChrome,
  type ShellDrawerOccupant,
} from "@/components/chat-shell/chat-shell-chrome-context";
import {
  openChatShellSurface,
  openDashboardShellSurface,
} from "@/components/chat-shell/ChatShellSurfaceHost";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import type { AgentDrawerSection } from "@/lib/agent-drawer-sections";
import { floatingSurfaceForTab } from "@/lib/graph-floating-surfaces";
import { iconByName } from "@/lib/icon-lookup";
import type { ChatTarget } from "@/lib/intelligence-context";
import type { StructureNode } from "@/lib/navigation";
import { createRecordApi } from "@/lib/object-types-api";
import { publicResourceIcon } from "@/lib/public-resource-icons";
import {
  PUBLIC_HOME_RESOURCES,
  publicResourceAncestorIds,
  type PublicResourceNode,
} from "@/lib/public-resources";
import {
  buildPluginContributionSections,
  buildShellResourceGroups,
  collectShellNodeAgentIds,
  findDashboardNode,
  groupShellNodesByAgentOwner,
  isShellStructurePage,
  personalAgentDrawerSection,
  shellResourceLabel,
  shellResourceTarget,
  type ShellResourceGroup,
} from "@/lib/shell-resources";
import { useStructure } from "@/lib/structure-context";
import { flattenStructureNodes } from "@/lib/structure-adapters";
import { useTenant } from "@/lib/tenant-context";
import { cn } from "@/lib/utils";

/** First token of display name (or email local-part) for the personal home label. */
export function homeLabelFromUser(user: {
  displayName?: string | null;
  email?: string | null;
} | null | undefined): string {
  const fromName = user?.displayName?.trim();
  if (fromName) {
    const first = fromName.split(/\s+/)[0];
    if (first) return first;
  }
  const local = user?.email?.trim().split("@")[0];
  if (local) return local;
  return "You";
}

function channelLabel(channel: PublicChannelRow): string {
  const slug = channel.slug?.trim();
  if (slug) return slug;
  return (channel.displayTitle || channel.title || "channel").replace(/^#/, "");
}

export type DirectoryAgentRow = {
  agentId: string;
  label: string;
};

type WorkspaceMember = Awaited<
  ReturnType<typeof fetchTenantMembers>
>["members"][number];

type InstalledPluginRow = { id: string; label: string };

type PluginContributionRow = {
  pluginId: string;
  objectType: string;
  objectId: string;
  role: "owner" | "shared";
};

export type DirectoryDocumentOpen = {
  agentId: string;
  artifactId: string;
  title: string;
  body: string;
};

function isDocumentArtifact(a: AiArtifact): boolean {
  const kind = (a.kind ?? "").toLowerCase();
  const name = (a.name ?? "").toLowerCase();
  if (kind === "document" || kind === "doc" || kind === "markdown") return true;
  if (name.endsWith(".md") || name.endsWith(".txt") || name.endsWith(".doc")) {
    return true;
  }
  return kind === "file" || kind === "";
}

export function ChatDirectorySidebar({
  homeLabel,
  homeAgentId,
  otherAgents = [],
  chatTarget,
  conversations,
  installChannels,
  cloudChannels,
  cloudLobbyOnline,
  entitlement,
  isVisitor,
  selectedResourceId,
  className,
  onSelectAgent,
  onSelectConversation,
  onSelectCloudChannel,
  onOpenResource,
  onCreated,
  onOpenDocument,
}: {
  /** First name (or fallback) for the personal home entity. */
  homeLabel: string;
  /** Persona agent id (`user-{id}`). */
  homeAgentId: string | null;
  /** Specialized agents (excludes Intelligence, persona, channel-*). */
  otherAgents?: DirectoryAgentRow[];
  chatTarget: ChatTarget;
  conversations: DmConversation[];
  installChannels: PublicChannelRow[];
  cloudChannels: PublicChannelRow[];
  cloudLobbyOnline: boolean;
  entitlement: PublicChatEntitlement | null;
  /** Visitors get public resources and the pinned Intelligence chat only. */
  isVisitor: boolean;
  /** Public resource open in the shell drawer, if any. */
  selectedResourceId?: string | null;
  className?: string;
  onSelectAgent: (
    agentId: string,
    label?: string,
    section?: AgentDrawerSection
  ) => void;
  onSelectConversation: (conversationId: string) => void;
  onSelectCloudChannel: (slug: string) => void;
  onOpenResource: (resourceId: string) => void;
  onCreated: () => void;
  onOpenDocument?: (doc: DirectoryDocumentOpen) => void;
}) {
  const [peopleQuery, setPeopleQuery] = useState("");
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMember[]>(
    []
  );
  const [installedPlugins, setInstalledPlugins] = useState<
    InstalledPluginRow[]
  >([]);
  const [pluginContributions, setPluginContributions] = useState<
    PluginContributionRow[]
  >([]);
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [docsByAgent, setDocsByAgent] = useState<
    Record<string, AiArtifact[]>
  >({});
  const [expandedResources, setExpandedResources] = useState<Set<string>>(
    () => new Set()
  );
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    () => new Set()
  );
  const [notificationCount, setNotificationCount] = useState(0);
  const [selectedPluginId, setSelectedPluginId] = useState<string | null>(null);
  const { user, activeTenantId } = useTenant();
  const { nodes } = useStructure();
  const shellChrome = useOptionalChatShellChrome();
  const isAdmin = Boolean(user?.isAdmin);

  useEffect(() => {
    if (!selectedResourceId) return;
    const ancestors = publicResourceAncestorIds(selectedResourceId);
    if (ancestors.length === 0) return;
    setExpandedResources((prev) => {
      if (ancestors.every((id) => prev.has(id))) return prev;
      return new Set([...prev, ...ancestors]);
    });
  }, [selectedResourceId]);

  const loadWorkspaceMembers = useCallback(async () => {
    if (!activeTenantId) {
      setWorkspaceMembers([]);
      return;
    }
    try {
      const r = await fetchTenantMembers(activeTenantId);
      setWorkspaceMembers(
        r.members.filter(
          (m) => m.id !== user?.id && m.id !== "system-local"
        )
      );
    } catch {
      setWorkspaceMembers([]);
    }
  }, [activeTenantId, user?.id]);

  useEffect(() => {
    if (isVisitor || !activeTenantId) {
      setWorkspaceMembers([]);
      setPeopleQuery("");
      setShowInvite(false);
      return;
    }
    void loadWorkspaceMembers();
  }, [activeTenantId, isVisitor, loadWorkspaceMembers]);

  const loadInstalledPlugins = useCallback(async () => {
    if (!activeTenantId) {
      setInstalledPlugins([]);
      setPluginContributions([]);
      return;
    }
    try {
      const res = await fetchInstalledCatalog();
      setPluginContributions(res.contributions ?? []);
      const byId = new Map(res.discovered.map((p) => [p.id, p]));
      const byRoot = new Map(
        res.discovered.map((p) => [p.pluginRoot.replace(/\\/g, "/"), p])
      );
      setInstalledPlugins(
        (res.plugins ?? []).map((row) => {
          const root = (row.plugin_root ?? "").replace(/\\/g, "/");
          const meta = byId.get(row.plugin_id) ?? (root ? byRoot.get(root) : undefined);
          return {
            id: row.plugin_id,
            label: meta?.name || row.plugin_id,
          };
        })
      );
    } catch {
      setInstalledPlugins([]);
      setPluginContributions([]);
    }
  }, [activeTenantId]);

  useEffect(() => {
    let cancelled = false;
    if (isVisitor || !activeTenantId) {
      setInstalledPlugins([]);
      setPluginContributions([]);
      return;
    }
    void (async () => {
      await loadInstalledPlugins();
      if (cancelled) {
        setInstalledPlugins([]);
        setPluginContributions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, isVisitor, loadInstalledPlugins]);

  useEffect(() => {
    if (isVisitor || !activeTenantId) {
      setNotificationCount(0);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetchNotifications({ unreadOnly: true, limit: 100 });
        if (!cancelled) setNotificationCount(res.notifications.length);
      } catch {
        if (!cancelled) setNotificationCount(0);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTenantId, isVisitor]);

  const ownershipAgentIds = useMemo(() => {
    if (isVisitor) return [];
    const ids = new Set<string>();
    if (homeAgentId) ids.add(homeAgentId);
    for (const c of [...installChannels, ...cloudChannels]) {
      const id = c.agentId?.trim();
      if (id) ids.add(id);
    }
    return [...ids];
  }, [homeAgentId, installChannels, cloudChannels, isVisitor]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next: Record<string, AiArtifact[]> = {};
      await Promise.all(
        ownershipAgentIds.map(async (agentId) => {
          try {
            const res = await fetchAiArtifacts(agentId, 40);
            next[agentId] = (res.artifacts ?? []).filter(isDocumentArtifact);
          } catch {
            next[agentId] = [];
          }
        })
      );
      if (!cancelled) setDocsByAgent(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, ownershipAgentIds]);

  const openDocument = async (agentId: string, artifact: AiArtifact) => {
    if (!onOpenDocument) return;
    try {
      const full = await fetchAiArtifact(artifact.id, agentId, true);
      onOpenDocument({
        agentId,
        artifactId: artifact.id,
        title: artifact.name || "Document",
        body: typeof full.content === "string" ? full.content : "",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open document");
    }
  };

  const renderDocuments = (agentId: string) => {
    const docs = docsByAgent[agentId] ?? [];
    if (docs.length === 0) return null;
    return (
      <div className="flex flex-col gap-0.5">
        <DirectoryRow
          label="Documents"
          icon={<FileTextIcon data-icon="inline-start" />}
          treeChild
          selected={false}
          onClick={() => undefined}
        />
        <div className="flex flex-col gap-0.5 ps-4">
          {docs.map((d) => (
            <DirectoryRow
              key={`${agentId}-${d.id}`}
              label={d.name || d.id.slice(0, 8)}
              icon={<FileTextIcon data-icon="inline-start" />}
              treeChild
              selected={false}
              onClick={() => void openDocument(agentId, d)}
            />
          ))}
        </div>
      </div>
    );
  };

  const peopleQ = peopleQuery.trim().toLowerCase();

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const flatShellNodes = useMemo(
    () => (isVisitor ? [] : flattenStructureNodes(nodes)),
    [isVisitor, nodes]
  );

  const pluginContributionMaps = useMemo(() => {
    // Hide every contributed StructureNode from the personal plane (shared
    // roots like Trading included). Plugins children use owner-only ids so
    // stale shared cross-claims cannot duplicate Trading Plan / Playbooks / Config.
    const hideNodeIds = new Map<string, Set<string>>();
    const ownerNodeIds = new Map<string, Set<string>>();
    const agentIds = new Map<string, Set<string>>();
    const installedIds = new Set(installedPlugins.map((p) => p.id));
    if (!isVisitor) {
      for (const c of pluginContributions) {
        if (!installedIds.has(c.pluginId)) continue;
        if (c.objectType === "StructureNode") {
          const hide = hideNodeIds.get(c.pluginId) ?? new Set<string>();
          hide.add(c.objectId);
          hideNodeIds.set(c.pluginId, hide);
          if (c.role === "owner") {
            const owned = ownerNodeIds.get(c.pluginId) ?? new Set<string>();
            owned.add(c.objectId);
            ownerNodeIds.set(c.pluginId, owned);
          }
        } else if (c.objectType === "Agent" && c.role === "owner") {
          const ids = agentIds.get(c.pluginId) ?? new Set<string>();
          ids.add(c.objectId);
          agentIds.set(c.pluginId, ids);
        }
      }
      // Scaffolded plugins seed a root whose id is the plugin id. Attribute
      // that subtree when an install predates the contribution registry so
      // its pages do not merge into the owner's personal Directory section.
      for (const plugin of installedPlugins) {
        if (hideNodeIds.has(plugin.id) || ownerNodeIds.has(plugin.id)) continue;
        const root = flatShellNodes.find(
          (node) => node.id === plugin.id && node.parentId === null
        );
        if (!root) continue;
        const ids = new Set<string>();
        const walk = (node: StructureNode) => {
          ids.add(node.id);
          for (const child of node.children) walk(child);
        };
        walk(root);
        hideNodeIds.set(plugin.id, ids);
        ownerNodeIds.set(plugin.id, new Set(ids));
      }
    }
    return { hideNodeIds, ownerNodeIds, agentIds };
  }, [flatShellNodes, installedPlugins, isVisitor, pluginContributions]);

  const hiddenShellNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const owned of pluginContributionMaps.hideNodeIds.values()) {
      for (const id of owned) ids.add(id);
    }
    return ids;
  }, [pluginContributionMaps]);

  const contributedAgentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const owned of pluginContributionMaps.agentIds.values()) {
      for (const id of owned) ids.add(id);
    }
    for (const nodeIds of pluginContributionMaps.ownerNodeIds.values()) {
      for (const id of collectShellNodeAgentIds(flatShellNodes, nodeIds)) {
        ids.add(id);
      }
    }
    return ids;
  }, [flatShellNodes, pluginContributionMaps]);

  const ownerGroups = useMemo(
    () =>
      isVisitor
        ? []
        : buildShellResourceGroups(nodes, {
            homeLabel,
            isAdmin,
            hiddenNodeIds: hiddenShellNodeIds,
          }),
    [homeLabel, isAdmin, isVisitor, nodes, hiddenShellNodeIds]
  );

  const visibleAgentIds = useMemo(
    () =>
      new Set(
        otherAgents
          .filter((a) => !contributedAgentIds.has(a.agentId))
          .map((a) => a.agentId)
      ),
    [contributedAgentIds, otherAgents]
  );

  const dashboardId = useMemo(
    () => (isVisitor ? null : findDashboardNode(nodes)?.id ?? null),
    [isVisitor, nodes]
  );

  const selectedShellNodeId = useMemo(() => {
    const occupant: ShellDrawerOccupant | null = shellChrome?.drawer ?? null;
    if (!occupant) return null;
    if (occupant.kind === "structure") return occupant.nodeId;
    if (occupant.kind === "plugin-page") return occupant.nodeId;
    if (occupant.kind === "dashboard") return dashboardId;
    if (occupant.kind === "canvas") {
      return flatShellNodes.find((node) => node.kind === "canvas")?.id ?? null;
    }
    if (occupant.kind === "app") {
      const found = flatShellNodes.find((node) => {
        const target = shellResourceTarget(node);
        return (
          target?.kind === "surface" && target.surface.tab === occupant.app.surface.tab
        );
      });
      return found?.id ?? null;
    }
    if (occupant.kind === "agent") {
      if (homeAgentId && occupant.agentId === homeAgentId) {
        const sectionNode = occupant.section
          ? flatShellNodes.find(
              (node) => personalAgentDrawerSection(node) === occupant.section
            )
          : null;
        if (sectionNode) return sectionNode.id;
        return (
          flatShellNodes.find(
            (node) => shellResourceTarget(node)?.kind === "self-agent"
          )?.id ?? null
        );
      }
      return (
        flatShellNodes.find((node) => {
          const target = shellResourceTarget(node);
          return target?.kind === "agent" && target.agentId === occupant.agentId;
        })?.id ?? null
      );
    }
    return null;
  }, [dashboardId, flatShellNodes, homeAgentId, shellChrome?.drawer]);

  const openShellResource = (nodeId: string) => {
    const node = flatShellNodes.find((n) => n.id === nodeId);
    if (!node) return;
    // Track which plugin this node belongs to (for sidebar highlighting).
    let isPluginNode = false;
    for (const [pluginId, ids] of pluginContributionMaps.ownerNodeIds) {
      if (ids.has(nodeId)) {
        setSelectedPluginId(pluginId);
        isPluginNode = true;
        break;
      }
    }
    if (!isPluginNode) {
      setSelectedPluginId(null);
    }
    if (node.kind === "canvas") {
      window.dispatchEvent(new CustomEvent("godmode:open-canvas"));
      return;
    }
    const target = shellResourceTarget(node);
    if (!target) {
      if (isShellStructurePage(node) && shellChrome) {
        shellChrome.openPageDrawer({
          kind: "structure",
          nodeId: node.id,
          label: shellResourceLabel(node, homeLabel),
        });
      }
      return;
    }
    if (target.kind === "agent") {
      const label = otherAgents.find((a) => a.agentId === target.agentId)?.label;
      onSelectAgent(target.agentId, label);
      return;
    }
    if (target.kind === "self-agent") {
      if (homeAgentId) onSelectAgent(homeAgentId, homeLabel);
      return;
    }
    if (target.kind === "surface" && homeAgentId) {
      const section = personalAgentDrawerSection(node);
      if (section) {
        onSelectAgent(homeAgentId, homeLabel, section);
        return;
      }
    }
    if (!shellChrome) return;
    if (target.kind === "dashboard") openDashboardShellSurface();
    if (target.kind === "surface") {
      openChatShellSurface({
        tab: target.surface.tab,
        detail: target.surface.detail,
      });
    }
  };

  const marketplaceSurface = floatingSurfaceForTab("marketplace");
  const marketplaceSelected =
    shellChrome?.drawer?.kind === "app" &&
    shellChrome.drawer.app.surface.tab === "marketplace";
  const openMarketplace = () => {
    setSelectedPluginId(null);
    if (!shellChrome || !marketplaceSurface) return;
    shellChrome.openPageDrawer({
      kind: "app",
      app: { surface: marketplaceSurface },
    });
  };

  const renderResourceNode = (node: PublicResourceNode, treeChild = false) => {
    const ResourceIcon = publicResourceIcon(node.id);
    const hasChildren = Boolean(node.children?.length);
    const expanded = hasChildren && expandedResources.has(node.id);

    return (
      <div key={node.id} className="flex flex-col gap-0.5">
        <div className="relative">
          <DirectoryRow
            label={node.label}
            icon={<ResourceIcon data-icon="inline-start" />}
            treeChild={treeChild}
            selected={selectedResourceId === node.id}
            className={hasChildren ? "pr-8" : undefined}
            onClick={() => {
              if (node.folder && hasChildren) {
                setExpandedResources((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                });
                return;
              }
              onOpenResource(node.id);
              if (hasChildren) {
                setExpandedResources((prev) => new Set(prev).add(node.id));
              }
            }}
          />
          {hasChildren ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={`${expanded ? "Collapse" : "Expand"} ${node.label}`}
              aria-expanded={expanded}
              onClick={() =>
                setExpandedResources((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                })
              }
            >
              {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </Button>
          ) : null}
        </div>
        {hasChildren && expanded ? (
          <div className="flex flex-col gap-0.5 ps-2">
            {node.children?.map((child) => renderResourceNode(child, true))}
          </div>
        ) : null}
      </div>
    );
  };

  const renderShellNode = (node: StructureNode, treeChild = false) => {
    const NodeIcon = iconByName(node.icon);
    const hasChildren = node.children.length > 0;
    const expanded = hasChildren && expandedResources.has(node.id);
    const isPersona = node.kind === "persona" && Boolean(homeAgentId);
    const label = shellResourceLabel(node, homeLabel);

    return (
      <div key={node.id} className="flex flex-col gap-0.5">
        <div className="relative">
          <DirectoryRow
            label={label}
            icon={<NodeIcon data-icon="inline-start" />}
            treeChild={treeChild}
            selected={
              selectedShellNodeId === node.id ||
              (isPersona && isAgentRowSelected(homeAgentId ?? ""))
            }
            className={hasChildren ? "pr-8" : undefined}
            onClick={() => {
              openShellResource(node.id);
              if (hasChildren) {
                setExpandedResources((prev) => new Set(prev).add(node.id));
              }
            }}
          />
          {hasChildren ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`}
              aria-expanded={expanded}
              onClick={() =>
                setExpandedResources((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                })
              }
            >
              {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </Button>
          ) : null}
        </div>
        {hasChildren && expanded ? (
          <div className="flex flex-col gap-0.5 ps-2">
            {node.children.map((child) => renderShellNode(child, true))}
          </div>
        ) : null}
        {isPersona && homeAgentId ? renderDocuments(homeAgentId) : null}
      </div>
    );
  };

  const filteredMembers = useMemo(() => {
    if (isVisitor) return [];
    if (!peopleQ) return workspaceMembers;
    return workspaceMembers.filter(
      (m) =>
        m.displayName.toLowerCase().includes(peopleQ) ||
        m.email.toLowerCase().includes(peopleQ) ||
        m.role.toLowerCase().includes(peopleQ)
    );
  }, [isVisitor, peopleQ, workspaceMembers]);

  const renderOwnerGroup = (group: ShellResourceGroup) => {
    if (group.key === "cloud") {
      if (
        localChannelRows.length === 0 &&
        godmodeChannelRows.length === 0 &&
        otherCloudChannelRows.length === 0
      ) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {cloudLobbyOnline ? "No channels" : "Cloud lobby offline"}
          </p>
        );
      }
      return (
        <>
          {localChannelRows}
          {godmodeChannelRows.length > 0 ? (
            <DirectorySubsection
              title="GodMode"
              sectionKey="chat-godmode"
              collapsed={collapsedSections.has("chat-godmode")}
              onToggle={() => toggleSection("chat-godmode")}
            >
              {godmodeChannelRows}
            </DirectorySubsection>
          ) : null}
          {otherCloudChannelRows}
        </>
      );
    }

    if (group.key === "agents" || group.key === "agent") {
      const grouped = groupShellNodesByAgentOwner(
        group.nodes,
        visibleAgentIds
      );
      const looseRows = grouped.unowned.map((node) => renderShellNode(node));

      const visibleAgents = otherAgents.filter((a) =>
        visibleAgentIds.has(a.agentId)
      );
      const renderAgentOwnedRow = (a: (typeof visibleAgents)[number]) => {
        const children = grouped.byAgent.get(a.agentId) ?? [];
        const rowKey = `agent-owned:${a.agentId}`;
        const expanded = children.length > 0 && expandedResources.has(rowKey);
        return (
          <div key={rowKey} className="flex flex-col gap-0.5">
            <div className="relative">
              <DirectoryRow
                label={a.label}
                icon={<BotIcon data-icon="inline-start" />}
                selected={isAgentRowSelected(a.agentId)}
                className={children.length > 0 ? "pr-8" : undefined}
                onClick={() => {
                  setSelectedPluginId(null);
                  onSelectAgent(a.agentId, a.label);
                  if (children.length > 0) {
                    setExpandedResources((prev) => new Set(prev).add(rowKey));
                  }
                }}
              />
              {children.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={`${expanded ? "Collapse" : "Expand"} ${a.label} pages`}
                  aria-expanded={expanded}
                  onClick={() =>
                    setExpandedResources((prev) => {
                      const next = new Set(prev);
                      if (next.has(rowKey)) next.delete(rowKey);
                      else next.add(rowKey);
                      return next;
                    })
                  }
                >
                  {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
                </Button>
              ) : null}
            </div>
            {expanded ? (
              <div className="flex flex-col gap-0.5 ps-2">
                {children.map((node) => renderShellNode(node, true))}
              </div>
            ) : null}
          </div>
        );
      };

      const codingAgentRows = visibleAgents
        .filter((a) => a.agentId.startsWith("cli-"))
        .map(renderAgentOwnedRow);
      const otherAgentRows = visibleAgents
        .filter((a) => !a.agentId.startsWith("cli-"))
        .map(renderAgentOwnedRow);

      if (
        looseRows.length === 0 &&
        codingAgentRows.length === 0 &&
        otherAgentRows.length === 0
      ) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">No agents</p>
        );
      }
      return (
        <>
          {looseRows}
          {otherAgentRows}
          {codingAgentRows.length > 0 ? (
            <DirectorySubsection
              title="Coding Agents"
              sectionKey="agents-coding"
              collapsed={collapsedSections.has("agents-coding")}
              onToggle={() => toggleSection("agents-coding")}
            >
              {codingAgentRows}
            </DirectorySubsection>
          ) : null}
        </>
      );
    }

    if (group.key === "marketplace") {
      return (
        <>
          {installedPlugins.map((plugin) => {
            const nodeIds = pluginContributionMaps.ownerNodeIds.get(plugin.id);
            const agentIds = pluginContributionMaps.agentIds.get(plugin.id);
            const pluginNodes = buildPluginContributionSections(
              flatShellNodes,
              nodeIds
            );
            const nodeAgentIds = collectShellNodeAgentIds(
              flatShellNodes,
              nodeIds
            );
            const pluginAgentRows = (agentIds
              ? otherAgents.filter(
                  (a) =>
                    agentIds.has(a.agentId) && !nodeAgentIds.has(a.agentId)
                )
              : []
            ).map((a) => (
              <DirectoryRow
                key={`marketplace-plugin-${plugin.id}-agent-${a.agentId}`}
                label={a.label}
                icon={<BotIcon data-icon="inline-start" />}
                treeChild
                selected={isAgentRowSelected(a.agentId)}
                onClick={() => { setSelectedPluginId(null); onSelectAgent(a.agentId, a.label); }}
              />
            ));
            const childCount = pluginNodes.length + pluginAgentRows.length;
            const rowKey = `marketplace-plugin-${plugin.id}`;
            const expanded = childCount > 0 && expandedResources.has(rowKey);
            // Find the plugin's root structure node (top-level contributed node).
            const rootNodeId = nodeIds
              ? [...nodeIds]
                  .filter((id) => {
                    const node = flatShellNodes.find((n) => n.id === id);
                    if (!node) return false;
                    // Prefer nodes whose ID contains the plugin id
                    return id.toLowerCase().includes(plugin.id.toLowerCase());
                  })[0] ??
                [...nodeIds]
                  .filter((id) => {
                    const node = flatShellNodes.find((n) => n.id === id);
                    return !!node && (!node.parentId || !nodeIds.has(node.parentId));
                  })[0] ??
                null
              : null;
            const pluginSelected = selectedPluginId === plugin.id;
            return (
              <div key={rowKey} className="flex flex-col gap-0.5">
                <div className="relative">
                  <DirectoryRow
                    label={plugin.label}
                    icon={<PackageIcon data-icon="inline-start" />}
                    selected={pluginSelected}
                    className={childCount > 0 ? "pr-8" : undefined}
                    onClick={() => {
                      setSelectedPluginId(plugin.id);
                      if (rootNodeId) {
                        openShellResource(rootNodeId);
                      } else {
                        openMarketplace();
                      }
                      if (childCount > 0) {
                        setExpandedResources((prev) => {
                          const next = new Set(prev);
                          next.add(rowKey);
                          return next;
                        });
                      }
                    }}
                  />
                  {childCount > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={`${expanded ? "Collapse" : "Expand"} ${plugin.label}`}
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedResources((prev) => {
                          const next = new Set(prev);
                          if (next.has(rowKey)) next.delete(rowKey);
                          else next.add(rowKey);
                          return next;
                        })
                      }
                    >
                      {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
                    </Button>
                  ) : null}
                </div>
                {expanded ? (
                  <div className="flex flex-col gap-0.5 ps-2">
                    {pluginNodes.map((node) => renderShellNode(node, true))}
                    {pluginAgentRows}
                  </div>
                ) : null}
              </div>
            );
          })}
          {installedPlugins.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              No plugins installed in this workspace
            </p>
          ) : null}
        </>
      );
    }

    if (group.key === "people") {
      const hasPeople = filteredMembers.length > 0;
      return (
        <>
          <div className="flex items-center gap-1 px-2 py-1">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupAddon align="inline-start">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={peopleQuery}
                onChange={(e) => setPeopleQuery(e.target.value)}
                placeholder="Search people"
                aria-label="Search people"
              />
            </InputGroup>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Add person by email"
              aria-expanded={showInvite}
              onClick={() => setShowInvite((open) => !open)}
            >
              <PlusIcon />
            </Button>
          </div>
          {showInvite ? (
            <form
              className="px-2 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                void addMemberByEmail();
              }}
            >
              <FieldGroup className="gap-2">
                <Field>
                  <FieldLabel htmlFor="chat-directory-people-email">
                    Email
                  </FieldLabel>
                  <Input
                    id="chat-directory-people-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="off"
                  />
                </Field>
                <Button
                  type="submit"
                  size="sm"
                  className="w-full"
                  disabled={busy || !email.trim()}
                >
                  Add to workspace
                </Button>
              </FieldGroup>
            </form>
          ) : null}
          {filteredMembers.map((member) => {
            const direct = conversations.find(
              (c) =>
                c.kind === "direct" &&
                !c.members.some((m) => m.memberKind === "agent") &&
                c.members.some((m) => m.userId === member.id)
            );
            return (
              <DirectoryRow
                key={`member-${member.id}`}
                label={member.displayName || member.email}
                icon={<UsersIcon data-icon="inline-start" />}
                unread={direct?.unreadCount}
                selected={
                  Boolean(direct) &&
                  chatTarget.kind === "conversation" &&
                  chatTarget.conversationId === direct?.id
                }
                disabled={busy}
                onClick={() => void openMemberChat(member)}
              />
            );
          })}
          {!hasPeople ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              {peopleQ ? "No matching people" : "No workspace members yet"}
            </p>
          ) : null}
        </>
      );
    }

    const ownedNodes = group.nodes;

    if (group.key === "platform") {
      const marketplaceRow = (
        <DirectoryRow
          label="Marketplace"
          icon={<StoreIcon data-icon="inline-start" />}
          selected={marketplaceSelected}
          disabled={!shellChrome || !marketplaceSurface}
          onClick={openMarketplace}
        />
      );
      const settingsIdx = ownedNodes.findIndex(
        (node) => node.id === "platform-settings" || node.kind === "settings"
      );
      const before =
        settingsIdx >= 0 ? ownedNodes.slice(0, settingsIdx) : ownedNodes;
      const after = settingsIdx >= 0 ? ownedNodes.slice(settingsIdx) : [];
      return (
        <>
          {before.map((node) => renderShellNode(node))}
          {marketplaceRow}
          {after.map((node) => renderShellNode(node))}
        </>
      );
    }

    if (ownedNodes.length === 0) {
      return (
        <p className="px-2 py-1 text-xs text-muted-foreground">No resources</p>
      );
    }

    return <>{ownedNodes.map((node) => renderShellNode(node))}</>;
  };

  const addMemberByEmail = async () => {
    const trimmed = email.trim();
    if (!trimmed || !activeTenantId) return;
    setBusy(true);
    try {
      const found = await lookupUserByEmail(trimmed);
      if (!found.user || found.user.id === user?.id) {
        toast.error("No other account found for that email");
        return;
      }
      await createRecordApi("TenantMembership", {
        user_id: found.user.id,
        tenant_id: activeTenantId,
        role: "viewer",
      });
      await loadWorkspaceMembers();
      setShowInvite(false);
      setEmail("");
      toast.success(
        `${found.user.displayName || found.user.email} added to this workspace`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not add person to workspace";
      if (message.includes("Membership already exists")) {
        await loadWorkspaceMembers();
        setShowInvite(false);
        setEmail("");
        toast.success("Already in this workspace");
      } else {
        toast.error(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const openMemberChat = async (member: WorkspaceMember) => {
    const existing = conversations.find(
      (c) =>
        c.kind === "direct" &&
        !c.members.some((m) => m.memberKind === "agent") &&
        c.members.some((m) => m.userId === member.id)
    );
    if (existing) {
      onSelectConversation(existing.id);
      return;
    }
    setBusy(true);
    try {
      const res = await createDmConversation({
        kind: "direct",
        memberUserIds: [member.id],
      });
      onCreated();
      onSelectConversation(res.conversation.id);
      setPeopleQuery("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start chat");
    } finally {
      setBusy(false);
    }
  };

  const cloudSelectedSlug =
    chatTarget.kind === "conversation" &&
    cloudChannels.some((c) => c.id === chatTarget.conversationId)
      ? cloudChannels.find((c) => c.id === chatTarget.conversationId)?.slug
      : null;

  function isAgentRowSelected(rowAgentId: string): boolean {
    if (chatTarget.kind === "agent" && chatTarget.agentId === rowAgentId) {
      return true;
    }
    if (chatTarget.kind !== "conversation") return false;
    const conv = conversations.find((c) => c.id === chatTarget.conversationId);
    if (!conv || conv.kind === "public") return false;
    return conv.members.some(
      (m) => m.memberKind === "agent" && m.agentId === rowAgentId
    );
  }

  const renderChannel = (
    c: PublicChannelRow,
    opts: { plane: "cloud" | "install" }
  ) => {
    const slug = channelLabel(c);
    const lobbySelected =
      opts.plane === "cloud"
        ? (chatTarget.kind === "conversation" &&
            chatTarget.conversationId === c.id) ||
          cloudSelectedSlug === c.slug
        : chatTarget.kind === "conversation" &&
          chatTarget.conversationId === c.id;
    const agentId = c.agentId?.trim() || null;
    const showAgent = Boolean(agentId);

    return (
      <div
        key={`${opts.plane}-${c.id || c.slug}`}
        className="flex flex-col gap-0.5"
      >
        <DirectoryRow
          label={slug}
          icon={<HashIcon data-icon="inline-start" />}
          unread={isVisitor ? 0 : c.unreadCount}
          selected={lobbySelected}
          disabled={isVisitor}
          onClick={() => {
            if (isVisitor) return;
            if (opts.plane === "cloud") onSelectCloudChannel(c.slug);
            else onSelectConversation(c.id);
          }}
        />
        {!isVisitor && showAgent && agentId ? (
          <DirectoryRow
            label={slug}
            icon={<BotIcon data-icon="inline-start" />}
            treeChild
            selected={isAgentRowSelected(agentId)}
            onClick={() => { setSelectedPluginId(null); onSelectAgent(agentId, slug); }}
          />
        ) : null}
        {!isVisitor && agentId ? renderDocuments(agentId) : null}
      </div>
    );
  };

  const godmodeCloudSlugs = new Set(["general", "dev", "roadmap", "support"]);
  const localChannelRows = installChannels.map((c) =>
    renderChannel(c, { plane: "install" })
  );
  const godmodeChannelRows = cloudChannels
    .filter((c) => godmodeCloudSlugs.has(c.slug.toLowerCase()))
    .map((c) => renderChannel(c, { plane: "cloud" }));
  const otherCloudChannelRows = cloudChannels
    .filter((c) => !godmodeCloudSlugs.has(c.slug.toLowerCase()))
    .map((c) => renderChannel(c, { plane: "cloud" }));

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 w-72 shrink-0 flex-col border-r border-border/70 bg-sidebar/80",
        className
      )}
    >
      {isVisitor ? (
        <div className="border-b px-3 py-2">
          <Alert className="border-amber-500/60 py-1.5 text-xs">
            <InfoIcon />
            <AlertDescription className="text-xs text-muted-foreground">
              Visitor mode is read-only outside chat.
            </AlertDescription>
          </Alert>
        </div>
      ) : (
        (() => {
          const blocked = !entitlement?.ok;
          const hasNotifications = notificationCount > 0;
          const tone = blocked
            ? "border-red-500/70"
            : hasNotifications
              ? "border-amber-500/70"
              : "border-emerald-500/70";
          const message = blocked
            ? "Public channels are read-only until Cloud, Seller, or paid Inference."
            : hasNotifications
              ? `${notificationCount} unread notification${notificationCount === 1 ? "" : "s"}.`
              : "Public channels are available.";
          return (
            <div className="border-b px-3 py-2">
              <Alert className={cn("py-1.5 text-xs", tone)}>
                <InfoIcon />
                <AlertDescription className="text-xs text-muted-foreground">
                  <span>{message}</span>
                  {blocked && hasNotifications ? (
                    <span className="ml-1">
                      {notificationCount} unread notification
                      {notificationCount === 1 ? "" : "s"}.
                    </span>
                  ) : null}
                </AlertDescription>
              </Alert>
            </div>
          );
        })()
      )}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 px-2 py-2">
          {isVisitor ? (
            <DirectorySection
              title="Home"
              icon={<HomeIcon />}
              sectionKey="public-home"
              collapsed={collapsedSections.has("public-home")}
              onToggle={() => toggleSection("public-home")}
            >
              {PUBLIC_HOME_RESOURCES.map((node) => renderResourceNode(node))}
            </DirectorySection>
          ) : (
            <>
              {ownerGroups.map((group, index) => {
                const GroupIcon = iconByName(group.icon);
                const sectionKey = `${group.key}:${group.ownerId ?? "self"}`;
                return (
                  <Fragment key={sectionKey}>
                    <DirectorySection
                      title={group.title}
                      icon={<GroupIcon />}
                      sectionKey={sectionKey}
                      collapsed={collapsedSections.has(sectionKey)}
                      onToggle={() => toggleSection(sectionKey)}
                    >
                      {renderOwnerGroup(group)}
                    </DirectorySection>
                    {index < ownerGroups.length - 1 ? (
                      <Separator className="my-1" />
                    ) : null}
                  </Fragment>
                );
              })}
              {ownerGroups.length === 0 ? (
                <p className="px-2 py-1 text-xs text-muted-foreground">
                  No owned resources yet
                </p>
              ) : null}
            </>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}

function DirectorySubsection({
  title,
  children,
  sectionKey,
  collapsed = false,
  onToggle,
}: {
  title: string;
  children: ReactNode;
  sectionKey?: string;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const collapsible = Boolean(sectionKey && onToggle);
  return (
    <div className="flex flex-col gap-0.5">
      {collapsible ? (
        <div className="relative">
          <button
            type="button"
            className="flex w-full items-center gap-1 px-2 pt-2 pb-0.5 pr-8 text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground/80 hover:text-muted-foreground"
            aria-expanded={!collapsed}
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
            onClick={onToggle}
          >
            <span className="min-w-0 flex-1 truncate">{title}</span>
          </button>
          <ChevronRightIcon
            className={cn(
              "pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground/80 transition-transform",
              !collapsed && "rotate-90"
            )}
          />
        </div>
      ) : (
        <div className="px-2 pt-2 pb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/80">
          {title}
        </div>
      )}
      {!collapsible || !collapsed ? children : null}
    </div>
  );
}

function DirectorySection({
  title,
  icon,
  sectionKey,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  icon?: ReactNode;
  sectionKey?: string;
  collapsed?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const content = sectionKey ? (
    <div className="relative">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-2 py-1 pr-8 text-left text-xs font-medium text-muted-foreground [&_svg]:size-3"
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
        onClick={onToggle}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{title}</span>
      </button>
      <ChevronRightIcon
        className={cn(
          "pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground transition-transform",
          !collapsed && "rotate-90"
        )}
        aria-hidden
      />
    </div>
  ) : (
    <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-muted-foreground [&_svg]:size-3">
      {icon}
      <span>{title}</span>
    </div>
  );

  return (
    <section className="flex flex-col gap-0.5">
      {content}
      {!collapsed ? <div className="flex flex-col gap-0.5">{children}</div> : null}
    </section>
  );
}

function DirectoryRow({
  label,
  icon,
  unread = 0,
  selected = false,
  disabled = false,
  /** Nest under a parent channel like a file-tree child. */
  treeChild = false,
  className,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  unread?: number;
  selected?: boolean;
  disabled?: boolean;
  treeChild?: boolean;
  className?: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant={selected ? "secondary" : "ghost"}
      size="sm"
      disabled={disabled}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "h-8 w-full justify-start px-2 font-normal",
        selected && "font-medium",
        treeChild && "ml-3 w-[calc(100%-0.75rem)] pl-2 text-muted-foreground",
        className
      )}
      onClick={onClick}
    >
      {treeChild ? (
        <CornerDownRightIcon
          className="size-3.5 shrink-0 opacity-60"
          aria-hidden
        />
      ) : null}
      {icon}
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {unread > 0 ? (
        <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px]">
          {unread}
        </Badge>
      ) : null}
    </Button>
  );
}


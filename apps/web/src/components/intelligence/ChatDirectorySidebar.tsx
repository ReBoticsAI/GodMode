import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
  agentIdForStructureNode,
  buildPluginContributionSections,
  buildShellResourceGroups,
  findDashboardNode,
  groupShellNodesByAgentOwner,
  isPathUnderPluginNodes,
  isPluginPageDrawerUnderOwners,
  personalAgentDrawerSection,
  primaryPluginStructureNode,
  shellResourceLabel,
  shellResourceTarget,
  type ShellResourceGroup,
} from "@/lib/shell-resources";
import { useStructure } from "@/lib/structure-context";
import {
  flattenStructureNodes,
  resolveRightSidebar,
} from "@/lib/structure-adapters";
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
  const { user, activeTenantId } = useTenant();
  const { nodes } = useStructure();
  const shellChrome = useOptionalChatShellChrome();
  const navigate = useNavigate();
  const { pathname } = useLocation();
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
    // roots like Trading included). Marketplace children use owner-only ids so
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
    }
    return { hideNodeIds, ownerNodeIds, agentIds };
  }, [installedPlugins, isVisitor, pluginContributions]);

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
    return ids;
  }, [pluginContributionMaps]);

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

  /**
   * Chat-first: keep `/home`, bind Ask <plugin agent>, mount page kinds in the
   * shell page drawer (Marketplace / Person / Canvas chrome). Legacy Structure
   * navigate remains when shell chrome is unavailable.
   */
  const openPluginStructureInShell = (node: StructureNode) => {
    if (!shellChrome) return false;
    const pageKind = node.kind?.trim();
    if (!pageKind) return false;
    const agentId = agentIdForStructureNode(node, flatShellNodes);
    if (agentId) {
      const label =
        otherAgents.find((a) => a.agentId === agentId)?.label ?? node.label;
      onSelectAgent(agentId, label);
    }
    shellChrome.openPageDrawer({
      kind: "plugin-page",
      nodeId: node.id,
      label: node.label,
      pageKind,
      path: node.path?.trim() || null,
      rightSidebar: resolveRightSidebar(node, flatShellNodes),
    });
    return true;
  };

  const openStructureNodePath = (node: StructureNode) => {
    if (openPluginStructureInShell(node)) return true;
    const path = node.path?.trim();
    // Outside chat-shell: Structure navigate mounts page kinds + rightSidebar.
    if (path && path !== "/") {
      navigate(path);
      return true;
    }
    const ownAgentId = node.agentId?.trim();
    if (ownAgentId) {
      const label =
        otherAgents.find((a) => a.agentId === ownAgentId)?.label ?? node.label;
      onSelectAgent(ownAgentId, label);
      return true;
    }
    return false;
  };

  const openShellResource = (nodeId: string) => {
    const node = flatShellNodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.kind === "canvas") {
      window.dispatchEvent(new CustomEvent("godmode:open-canvas"));
      return;
    }
    const target = shellResourceTarget(node);
    if (!target) {
      openStructureNodePath(node);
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
      if (cloudChannels.length === 0) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {cloudLobbyOnline ? "No channels" : "Cloud lobby offline"}
          </p>
        );
      }
      return cloudChannels.map((c) => renderChannel(c, { plane: "cloud" }));
    }

    if (group.key === "install") {
      if (installChannels.length === 0) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            No channels
          </p>
        );
      }
      return installChannels.map((c) => renderChannel(c, { plane: "install" }));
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
      const agentRows = visibleAgents.map((a) => {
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
      });
      if (looseRows.length === 0 && agentRows.length === 0) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">No agents</p>
        );
      }
      return (
        <>
          {looseRows}
          {agentRows}
        </>
      );
    }

    if (group.key === "marketplace") {
      return (
        <>
          <DirectoryRow
            label="Browse Marketplace"
            icon={<StoreIcon data-icon="inline-start" />}
            selected={marketplaceSelected}
            disabled={!shellChrome || !marketplaceSurface}
            onClick={openMarketplace}
          />
          {installedPlugins.map((plugin) => {
            const ownerNodeIds = pluginContributionMaps.ownerNodeIds.get(
              plugin.id
            );
            const agentIds = pluginContributionMaps.agentIds.get(plugin.id);
            const pluginNodes = buildPluginContributionSections(
              flatShellNodes,
              ownerNodeIds
            );
            const primaryNode = primaryPluginStructureNode(
              flatShellNodes,
              ownerNodeIds
            );
            const primaryAgentId =
              primaryNode?.agentId?.trim() ||
              (agentIds ? [...agentIds][0] : undefined);
            const pluginSelected =
              (primaryAgentId
                ? isAgentRowSelected(primaryAgentId)
                : false) ||
              isPathUnderPluginNodes(pathname, flatShellNodes, ownerNodeIds) ||
              isPluginPageDrawerUnderOwners(
                shellChrome?.pageDrawer,
                ownerNodeIds
              );
            // Always list contributed agents under the plugin (even when a
            // structure node also carries the same agentId) so plugin agents
            // stay visible as an Agent row.
            const pluginAgentRows = (agentIds
              ? otherAgents.filter((a) => agentIds.has(a.agentId))
              : []
            ).map((a) => (
              <DirectoryRow
                key={`marketplace-plugin-${plugin.id}-agent-${a.agentId}`}
                label={a.label}
                icon={<BotIcon data-icon="inline-start" />}
                treeChild
                selected={isAgentRowSelected(a.agentId)}
                onClick={() => onSelectAgent(a.agentId, a.label)}
              />
            ));
            const childCount = pluginNodes.length + pluginAgentRows.length;
            const rowKey = `marketplace-plugin-${plugin.id}`;
            const expanded = childCount > 0 && expandedResources.has(rowKey);
            const openPlugin = () => {
              if (primaryNode && openStructureNodePath(primaryNode)) return;
              if (primaryAgentId) {
                const label =
                  otherAgents.find((a) => a.agentId === primaryAgentId)
                    ?.label ?? plugin.label;
                onSelectAgent(primaryAgentId, label);
                return;
              }
              openMarketplace();
            };
            return (
              <div key={rowKey} className="flex flex-col gap-0.5">
                <div className="relative">
                  <DirectoryRow
                    label={plugin.label}
                    icon={<PackageIcon data-icon="inline-start" />}
                    treeChild
                    selected={pluginSelected}
                    className={childCount > 0 ? "pr-8" : undefined}
                    onClick={() => {
                      if (childCount > 0) {
                        setExpandedResources((prev) => {
                          const next = new Set(prev);
                          next.add(rowKey);
                          return next;
                        });
                      }
                      openPlugin();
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
            onClick={() => onSelectAgent(agentId, slug)}
          />
        ) : null}
        {!isVisitor && agentId ? renderDocuments(agentId) : null}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 w-72 shrink-0 flex-col border-r bg-sidebar",
        className
      )}
    >
      {isVisitor ? (
        <div className="border-b px-3 py-2">
          <Alert className="py-1.5 text-xs">
            <InfoIcon />
            <AlertDescription className="text-xs text-muted-foreground">
              Visitor mode is read-only outside chat.
            </AlertDescription>
          </Alert>
        </div>
      ) : !entitlement?.ok ? (
        <div className="border-b px-3 py-2">
          <Alert className="py-1.5 text-xs">
            <InfoIcon />
            <AlertDescription className="text-xs text-muted-foreground">
              Public channels are read-only until Cloud, Seller, or paid
              Inference.
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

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


import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  BotIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloudIcon,
  CornerDownRightIcon,
  FileTextIcon,
  HashIcon,
  HomeIcon,
  InfoIcon,
  MessageCircleIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  createDmConversation,
  fetchAiArtifact,
  fetchAiArtifacts,
  fetchDmContacts,
  type AiArtifact,
  type DmContact,
  type DmConversation,
  type PublicChannelRow,
  type PublicChatEntitlement,
} from "@/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  useOptionalChatShellChrome,
  type ShellDrawerOccupant,
} from "@/components/chat-shell/chat-shell-chrome-context";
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
import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { iconByName } from "@/lib/icon-lookup";
import type { ChatTarget } from "@/lib/intelligence-context";
import type { StructureNode } from "@/lib/navigation";
import { publicResourceIcon } from "@/lib/public-resource-icons";
import {
  PUBLIC_HOME_RESOURCES,
  publicResourceAncestorIds,
  type PublicResourceNode,
} from "@/lib/public-resources";
import {
  buildShellResourceGroups,
  findDashboardNode,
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
  /** Visitors get public resources and read-only channel listings only. */
  isVisitor: boolean;
  /** Public resource open in the shell drawer, if any. */
  selectedResourceId?: string | null;
  className?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectConversation: (conversationId: string) => void;
  onSelectCloudChannel: (slug: string) => void;
  onOpenResource: (resourceId: string) => void;
  onCreated: () => void;
  onOpenDocument?: (doc: DirectoryDocumentOpen) => void;
}) {
  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<DmContact[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [email, setEmail] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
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
  const { user } = useTenant();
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

  useEffect(() => {
    if (isVisitor) {
      setContacts([]);
      setQuery("");
      return;
    }
    void fetchDmContacts()
      .then((r) => setContacts(r.contacts))
      .catch(() => setContacts([]));
  }, [isVisitor]);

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
  }, [ownershipAgentIds]);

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
    const docs = (docsByAgent[agentId] ?? []).filter((d) => {
      if (!q) return true;
      return (d.name ?? "").toLowerCase().includes(q);
    });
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

  const q = query.trim().toLowerCase();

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

  const ownerGroups = useMemo(
    () =>
      isVisitor
        ? []
        : buildShellResourceGroups(nodes, { homeLabel, isAdmin }),
    [homeLabel, isAdmin, isVisitor, nodes]
  );

  const dashboardId = useMemo(
    () => (isVisitor ? null : findDashboardNode(nodes)?.id ?? null),
    [isVisitor, nodes]
  );

  const selectedShellNodeId = useMemo(() => {
    const occupant: ShellDrawerOccupant | null = shellChrome?.drawer ?? null;
    if (!occupant) return null;
    if (occupant.kind === "dashboard") return dashboardId;
    if (occupant.kind === "app") {
      const found = flatShellNodes.find((node) => {
        const target = shellResourceTarget(node);
        return (
          target?.kind === "surface" && target.surface.tab === occupant.app.surface.tab
        );
      });
      return found?.id ?? null;
    }
    return null;
  }, [dashboardId, flatShellNodes, shellChrome?.drawer]);

  const openShellResource = (nodeId: string) => {
    const node = flatShellNodes.find((n) => n.id === nodeId);
    if (!node) return;
    const target = shellResourceTarget(node);
    if (!target) return;
    if (target.kind === "agent") {
      onSelectAgent(target.agentId);
      return;
    }
    if (!shellChrome) return;
    if (target.kind === "dashboard") shellChrome.openDashboardDrawer();
    if (target.kind === "surface") {
      shellChrome.openPageDrawer({
        kind: "app",
        app: { surface: target.surface },
      });
    }
  };

  const filterResourceNode = (
    node: PublicResourceNode
  ): PublicResourceNode | null => {
    if (!q) return node;
    const children = node.children
      ?.map(filterResourceNode)
      .filter((child): child is PublicResourceNode => child !== null);
    if (node.label.toLowerCase().includes(q)) return node;
    if (children?.length) return { ...node, children };
    return null;
  };

  const filteredPublicResources = useMemo(
    () =>
      PUBLIC_HOME_RESOURCES.map(filterResourceNode).filter(
        (node): node is PublicResourceNode => node !== null
      ),
    [q]
  );

  const renderResourceNode = (node: PublicResourceNode, treeChild = false) => {
    const ResourceIcon = publicResourceIcon(node.id);
    const hasChildren = Boolean(node.children?.length);
    const expanded = hasChildren && (Boolean(q) || expandedResources.has(node.id));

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

  const filterShellNode = (node: StructureNode): StructureNode | null => {
    if (!q) return node;
    const children = node.children
      .map(filterShellNode)
      .filter((child): child is StructureNode => child !== null);
    if (node.label.toLowerCase().includes(q)) return node;
    if (children.length > 0) return { ...node, children };
    return null;
  };

  const renderShellNode = (node: StructureNode, treeChild = false) => {
    const NodeIcon = iconByName(node.icon);
    const hasChildren = node.children.length > 0;
    const expanded = hasChildren && (Boolean(q) || expandedResources.has(node.id));

    return (
      <div key={node.id} className="flex flex-col gap-0.5">
        <div className="relative">
          <DirectoryRow
            label={node.label}
            icon={<NodeIcon data-icon="inline-start" />}
            treeChild={treeChild}
            selected={selectedShellNodeId === node.id}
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
            {node.children.map((child) => renderShellNode(child, true))}
          </div>
        ) : null}
      </div>
    );
  };

  const privateDirects = useMemo(
    () =>
      conversations.filter((c) => {
        if (isVisitor || c.kind !== "direct") return false;
        // Agent 1:1s live under Home / Intelligence / channel nests, not People.
        if (c.members.some((m) => m.memberKind === "agent")) return false;
        if (!q) return true;
        return (c.displayTitle || c.title || "").toLowerCase().includes(q);
      }),
    [conversations, isVisitor, q]
  );

  const privateGroups = useMemo(
    () =>
      conversations.filter((c) => {
        if (isVisitor || c.kind !== "group") return false;
        if (!q) return true;
        return (c.displayTitle || c.title || "").toLowerCase().includes(q);
      }),
    [conversations, isVisitor, q]
  );

  const filteredInstall = useMemo(
    () =>
      installChannels.filter((c) =>
        !q
          ? true
          : c.displayTitle.toLowerCase().includes(q) ||
            c.slug.includes(q) ||
            (c.agentId?.toLowerCase().includes(q) ?? false)
      ),
    [installChannels, q]
  );

  const filteredCloud = useMemo(
    () =>
      cloudChannels.filter((c) =>
        !q
          ? true
          : c.displayTitle.toLowerCase().includes(q) ||
            c.slug.includes(q) ||
            (c.agentId?.toLowerCase().includes(q) ?? false)
      ),
    [cloudChannels, q]
  );

  const filteredContacts = useMemo(() => {
    if (isVisitor || !q) return [];
    return contacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.username?.toLowerCase().includes(q) ?? false) ||
        c.email.toLowerCase().includes(q)
    );
  }, [contacts, isVisitor, q]);

  const showHome =
    !isVisitor &&
    Boolean(homeAgentId) &&
    (!q ||
      homeLabel.toLowerCase().includes(q) ||
      "digital you".includes(q) ||
      "you".includes(q));

  const filteredOtherAgents = useMemo(
    () =>
      otherAgents.filter((a) =>
        !q ? true : a.label.toLowerCase().includes(q) || a.agentId.toLowerCase().includes(q)
      ),
    [otherAgents, q]
  );

  const renderOwnerGroup = (group: ShellResourceGroup) => {
    if (group.key === "cloud") {
      if (filteredCloud.length === 0) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {cloudLobbyOnline ? "No channels" : "Cloud lobby offline"}
          </p>
        );
      }
      return filteredCloud.map((c) => renderChannel(c, { plane: "cloud" }));
    }

    if (group.key === "install") {
      if (filteredInstall.length === 0) {
        return (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            No channels
          </p>
        );
      }
      return filteredInstall.map((c) => renderChannel(c, { plane: "install" }));
    }

    const ownedNodes = group.nodes
      .map(filterShellNode)
      .filter((node): node is StructureNode => node !== null);

    const personaRows =
      group.key === "person" && homeAgentId && showHome ? (
        <>
          <DirectoryRow
            label={homeLabel}
            icon={<UserIcon data-icon="inline-start" />}
            selected={isAgentRowSelected(homeAgentId)}
            onClick={() => onSelectAgent(homeAgentId)}
          />
          {renderDocuments(homeAgentId)}
        </>
      ) : null;

    const peopleRows =
      group.key === "person" ? (
        <>
          {privateDirects.map((c) => (
            <DirectoryRow
              key={c.id}
              label={c.displayTitle || c.title || "Direct message"}
              icon={<MessageCircleIcon data-icon="inline-start" />}
              unread={c.unreadCount}
              selected={
                chatTarget.kind === "conversation" &&
                chatTarget.conversationId === c.id
              }
              onClick={() => onSelectConversation(c.id)}
            />
          ))}
          {privateGroups.map((c) => (
            <DirectoryRow
              key={c.id}
              label={c.displayTitle || c.title || "Group"}
              icon={<UsersIcon data-icon="inline-start" />}
              unread={c.unreadCount}
              selected={
                chatTarget.kind === "conversation" &&
                chatTarget.conversationId === c.id
              }
              onClick={() => onSelectConversation(c.id)}
            />
          ))}
          {filteredContacts.map((c) => (
            <DirectoryRow
              key={`contact-${c.id}`}
              label={c.username ? `@${c.username}` : c.displayName || c.email}
              icon={<UsersIcon data-icon="inline-start" />}
              disabled={busy}
              onClick={() => void startWithContact(c)}
            />
          ))}
          {!q &&
          privateDirects.length === 0 &&
          privateGroups.length === 0 &&
          filteredContacts.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              No people yet
            </p>
          ) : null}
        </>
      ) : null;

    const agentRows =
      group.key === "platform" || group.key === "agent" ? (
        <>
          {filteredOtherAgents.map((a) => (
            <DirectoryRow
              key={`agent-${a.agentId}`}
              label={a.label}
              icon={<BotIcon data-icon="inline-start" />}
              selected={isAgentRowSelected(a.agentId)}
              onClick={() => onSelectAgent(a.agentId)}
            />
          ))}
          {q && filteredOtherAgents.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              No matching agents
            </p>
          ) : null}
        </>
      ) : null;

    const hasRows =
      ownedNodes.length > 0 ||
      personaRows != null ||
      peopleRows != null ||
      agentRows != null;

    if (!hasRows) {
      return (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {q ? "No matching resources" : "No resources"}
        </p>
      );
    }

    return (
      <>
        {personaRows}
        {ownedNodes.map((node) => renderShellNode(node))}
        {peopleRows}
        {agentRows}
      </>
    );
  };

  const startWithEmail = async () => {
    const trimmed = email.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const found = await fetchDmContacts(trimmed);
      const contact = found.contacts.find(
        (c) => c.email.toLowerCase() === trimmed.toLowerCase()
      );
      if (!contact) {
        toast.error("No contact found for that email");
        return;
      }
      const title = groupTitle.trim();
      const res = await createDmConversation({
        kind: title ? "group" : "direct",
        title: title || undefined,
        memberUserIds: [contact.id],
      });
      onCreated();
      onSelectConversation(res.conversation.id);
      setShowNew(false);
      setEmail("");
      setGroupTitle("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start chat");
    } finally {
      setBusy(false);
    }
  };

  const startWithContact = async (contact: DmContact) => {
    setBusy(true);
    try {
      const res = await createDmConversation({
        kind: "direct",
        memberUserIds: [contact.id],
      });
      onCreated();
      onSelectConversation(res.conversation.id);
      setQuery("");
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
    const showAgent =
      Boolean(agentId) &&
      (!q ||
        lobbySelected ||
        (agentId?.toLowerCase().includes(q) ?? false) ||
        "agent".includes(q));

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
            onClick={() => onSelectAgent(agentId)}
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
      {!isVisitor ? (
        <div className="flex items-center gap-1 border-b px-3 py-2">
          <InputGroup className="min-w-0 flex-1">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search channels, people, and contacts"
            />
          </InputGroup>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="New conversation"
            aria-expanded={showNew}
            onClick={() => setShowNew((open) => !open)}
          >
            <PlusIcon />
          </Button>
        </div>
      ) : null}

      {!isVisitor && showNew ? (
        <form
          className="border-b px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            void startWithEmail();
          }}
        >
          <FieldGroup className="gap-2">
            <Field>
              <FieldLabel htmlFor="chat-directory-email">Email</FieldLabel>
              <Input
                id="chat-directory-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="off"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="chat-directory-channel">
                Private group name
              </FieldLabel>
              <Input
                id="chat-directory-channel"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Optional"
                autoComplete="off"
              />
            </Field>
            <Button
              type="submit"
              size="sm"
              className="w-full"
              disabled={busy || !email.trim()}
            >
              Start chat
            </Button>
          </FieldGroup>
        </form>
      ) : null}

      {!entitlement?.ok ? (
        <div className="border-b px-3 py-2">
          <Alert className="py-1.5 text-xs">
            <InfoIcon />
            <AlertDescription className="text-xs text-muted-foreground">
              {isVisitor
                ? "Public channels are read-only in visitor mode."
                : "Public channels are read-only until Cloud, Seller, or paid Inference."}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 px-2 py-2">
          {isVisitor ? (
            <>
              <DirectorySection
                title="Home"
                icon={<HomeIcon />}
                sectionKey="public-home"
                collapsed={!q && collapsedSections.has("public-home")}
                onToggle={() => toggleSection("public-home")}
              >
                {filteredPublicResources.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    No matching pages
                  </p>
                ) : (
                  filteredPublicResources.map((node) =>
                    renderResourceNode(node)
                  )
                )}
              </DirectorySection>
              <Separator className="my-1" />

              <DirectorySection
                title="Cloud"
                icon={<CloudIcon />}
                sectionKey="public-cloud"
                collapsed={!q && collapsedSections.has("public-cloud")}
                onToggle={() => toggleSection("public-cloud")}
              >
                {!cloudLobbyOnline && filteredCloud.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    Cloud lobby offline
                  </p>
                ) : filteredCloud.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    No channels
                  </p>
                ) : (
                  filteredCloud.map((c) => renderChannel(c, { plane: "cloud" }))
                )}
              </DirectorySection>

              <Separator className="my-1" />

              <DirectorySection
                title="This install"
                icon={<ServerIcon />}
                sectionKey="public-install"
                collapsed={!q && collapsedSections.has("public-install")}
                onToggle={() => toggleSection("public-install")}
              >
                {filteredInstall.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    No channels
                  </p>
                ) : (
                  filteredInstall.map((c) =>
                    renderChannel(c, { plane: "install" })
                  )
                )}
              </DirectorySection>
            </>
          ) : (
            <>
              {ownerGroups.map((group, index) => {
                const GroupIcon = iconByName(group.icon);
                const sectionKey = `${group.key}:${group.ownerId ?? "self"}`;
                return (
                  <Fragment key={sectionKey}>
                    <DirectorySection
                      title={group.title}
                      subtitle={group.ownerLabel}
                      icon={<GroupIcon />}
                      sectionKey={sectionKey}
                      collapsed={!q && collapsedSections.has(sectionKey)}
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
      {!isVisitor ? (
        <div className="flex shrink-0 flex-col gap-2 border-t px-3 py-2">
          <WorkspaceSwitcher />
        </div>
      ) : null}
    </aside>
  );
}

function DirectorySection({
  title,
  icon,
  subtitle,
  sectionKey,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  icon?: ReactNode;
  subtitle?: string;
  sectionKey?: string;
  collapsed?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const content = sectionKey ? (
    <button
      type="button"
      className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-xs font-medium text-muted-foreground [&_svg]:size-3"
      aria-expanded={!collapsed}
      aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
      onClick={onToggle}
    >
      {collapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}
      {icon}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {subtitle ? (
        <span className="truncate text-[10px] font-normal opacity-70">
          {subtitle}
        </span>
      ) : null}
    </button>
  ) : (
    <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-muted-foreground [&_svg]:size-3">
      {icon}
      <span>{title}</span>
      {subtitle ? (
        <span className="truncate text-[10px] font-normal opacity-70">
          {subtitle}
        </span>
      ) : null}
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


import { useEffect, useState } from "react";
import {
  BotIcon,
  CrownIcon,
  RefreshCwIcon,
  UsersIcon,
} from "lucide-react";
import {
  fetchDmConversation,
  fetchDmDirectory,
  type DmConversation,
  type PublicChannelRow,
} from "@/api";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  conversationMemberRows,
  publicChannelMemberRows,
} from "@/lib/conversation-members";
import { useIntelligence } from "@/lib/intelligence-context";
import { useTenant } from "@/lib/tenant-context";

/**
 * Channel and DM members for the dynamic drawer tab. This replaces the old
 * Context > Members placeholder, which never rendered real conversation data.
 */
export function ConversationMembersPanel({
  conversationId,
}: {
  conversationId: string;
}) {
  const { dmConversations, refreshDmConversations } = useIntelligence();
  const { user } = useTenant();
  const cached = dmConversations.find((item) => item.id === conversationId);
  const [conversation, setConversation] = useState<DmConversation | null>(
    cached ?? null
  );
  const [channel, setChannel] = useState<PublicChannelRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchDmDirectory()
      .then((res) => {
        if (!cancelled) {
          setChannel(
            [...res.installChannels, ...res.cloudChannels].find(
              (item) => item.id === conversationId
            ) ?? null
          );
        }
      })
      .catch(() => {
        if (!cancelled) setChannel(null);
      });
    void fetchDmConversation(conversationId)
      .then((res) => {
        if (!cancelled) setConversation(res.conversation);
      })
      .catch(() => {
        if (!cancelled) {
          const fallback = dmConversations.find(
            (item) => item.id === conversationId
          );
          setConversation(fallback ?? null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, dmConversations, reloadKey]);

  const detailedRows = conversationMemberRows(conversation);
  const rows =
    detailedRows.length > 0
      ? detailedRows
      : publicChannelMemberRows(channel, user);

  const refresh = () => {
    void refreshDmConversations();
    setReloadKey((key) => key + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <UsersIcon className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          Members
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {conversation?.displayTitle ?? channel?.displayTitle ?? "Conversation"}
        </span>
      </div>
      <Separator />
      <ScrollArea className="min-h-0 flex-1">
        {rows.length === 0 ? (
          <Empty className="m-3 border border-dashed">
            <EmptyHeader>
              <EmptyTitle>
                {loading ? "Loading members" : "No members loaded"}
              </EmptyTitle>
              <EmptyDescription>
                {loading
                  ? "Reading this conversation's member list."
                  : "Open the conversation again, or refresh its member list."}
              </EmptyDescription>
            </EmptyHeader>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refresh}
            >
              <RefreshCwIcon data-icon="inline-start" />
              Refresh
            </Button>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-1 p-2">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted/50"
              >
                {row.kind === "agent" ? (
                  <BotIcon className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <UsersIcon className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{row.label}</span>
                  {row.detail ? (
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {row.detail}
                    </span>
                  ) : null}
                </span>
                {row.role === "owner" ? (
                  <CrownIcon
                    className="size-3.5 shrink-0 text-amber-500"
                    aria-label="Owner"
                  />
                ) : (
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    Member
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}

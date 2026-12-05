import { useEffect, useMemo, useRef, useState } from "react";
import { BotIcon, SearchIcon, UsersIcon } from "lucide-react";
import {
  fetchAiAgents,
  fetchTenantMembers,
  type AiAgent,
} from "@/api";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  buildAgentDrawerSwitchOptions,
  filterAgentDrawerSwitchOptions,
  type AgentDrawerSwitchOption,
} from "@/lib/agent-drawer-switcher";
import { useTenant } from "@/lib/tenant-context";
import { cn } from "@/lib/utils";

type WorkspaceMember = Awaited<
  ReturnType<typeof fetchTenantMembers>
>["members"][number];

/**
 * Inline agent/person switch for the Agent drawer. Unlike the old portal-based
 * pickers this stays inside the narrow right sidebar and only changes state
 * through the supplied callback.
 */
export function AgentDrawerSwitcher({
  currentAgentId,
  homeAgentId,
  homeLabel,
  onSelect,
}: {
  currentAgentId: string;
  homeAgentId: string | null;
  homeLabel: string;
  onSelect: (option: AgentDrawerSwitchOption) => void;
}) {
  const { user, activeTenantId } = useTenant();
  const [agents, setAgents] = useState<AiAgent[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAiAgents()
      .then((res) => {
        if (!cancelled) setAgents(res.agents ?? []);
      })
      .catch(() => {
        if (!cancelled) setAgents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!activeTenantId) {
      setMembers([]);
      return;
    }
    void fetchTenantMembers(activeTenantId)
      .then((res) => {
        if (!cancelled) {
          setMembers(
            res.members.filter(
              (member) => member.id !== user?.id && member.id !== "system-local"
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, user?.id]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const options = useMemo(
    () =>
      buildAgentDrawerSwitchOptions({
        agents,
        members,
        homeAgentId,
        homeLabel,
        currentAgentId,
      }),
    [agents, members, homeAgentId, homeLabel, currentAgentId]
  );

  const visibleOptions = useMemo(
    () => filterAgentDrawerSwitchOptions(options, query).slice(0, 12),
    [options, query]
  );

  const selectOption = (option: AgentDrawerSwitchOption) => {
    onSelect(option);
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="shrink-0 border-b px-2 py-2">
      <InputGroup className="h-8">
        <InputGroupAddon align="inline-start">
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && visibleOptions[0]) {
              event.preventDefault();
              selectOption(visibleOptions[0]);
            }
          }}
          placeholder="Switch agent or person"
          aria-label="Switch agent or person"
          aria-expanded={open}
          aria-controls="agent-drawer-switcher-results"
          role="combobox"
        />
      </InputGroup>
      {open ? (
        <div
          id="agent-drawer-switcher-results"
          role="listbox"
          aria-label="Agents and people"
          className="mt-1 max-h-44 overflow-y-auto overscroll-y-contain rounded-md border bg-popover p-1 shadow-sm"
        >
          {visibleOptions.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              No matching agents or people
            </p>
          ) : (
            visibleOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={option.id === currentAgentId}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs",
                  option.id === currentAgentId
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-accent hover:text-accent-foreground"
                )}
                onClick={() => selectOption(option)}
              >
                {option.kind === "person" ? (
                  <UsersIcon className="size-3.5 shrink-0" />
                ) : (
                  <BotIcon className="size-3.5 shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {option.kind === "person" ? "Person" : "Agent"}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

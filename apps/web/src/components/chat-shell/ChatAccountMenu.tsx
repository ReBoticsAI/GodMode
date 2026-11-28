import { LogOutIcon, SettingsIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { logoutAuth } from "@/api";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openChatShellSurface } from "@/components/chat-shell/ChatShellSurfaceHost";
import { SETTINGS_PATH } from "@/lib/navigation";
import {
  ACTIVE_AGENT_KEY,
  LEGACY_ACTIVE_AGENT_KEY,
  writeMigratedKey,
} from "@/lib/storage-keys";
import { useTenant } from "@/lib/tenant-context";

export function ChatAccountMenu() {
  const navigate = useNavigate();
  const { user, refresh } = useTenant();
  const display = user?.displayName || user?.email || "Account";
  const initials =
    display
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";

  const openSettings = () => {
    const opened = openChatShellSurface({ path: SETTINGS_PATH });
    if (!opened) navigate(SETTINGS_PATH);
  };

  const signOut = async () => {
    try {
      await logoutAuth();
    } catch {
      /* still clear local session below */
    }
    writeMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY, "intelligence");
    await refresh();
    window.location.assign("/");
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Account menu"
          >
            <Avatar className="size-7">
              <AvatarFallback className="text-xs">{initials}</AvatarFallback>
            </Avatar>
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal">
          <span className="truncate text-sm font-medium text-foreground">
            {display}
          </span>
          {user?.email && user.email !== display ? (
            <span className="truncate text-xs text-muted-foreground">
              {user.email}
            </span>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openSettings}>
          <SettingsIcon />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => void signOut()}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

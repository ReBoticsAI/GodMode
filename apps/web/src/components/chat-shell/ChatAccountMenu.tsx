import { useState } from "react";
import { Building2Icon, LogOutIcon, PlusIcon } from "lucide-react";
import { logoutAuth } from "@/api";
import { CreateWorkspaceDialog } from "@/components/CreateWorkspaceDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ACTIVE_AGENT_KEY,
  LEGACY_ACTIVE_AGENT_KEY,
  writeMigratedKey,
} from "@/lib/storage-keys";
import { useTenant } from "@/lib/tenant-context";

export function ChatAccountMenu() {
  const { user, tenants, activeTenantId, setTenant, refresh } = useTenant();
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const display = user?.displayName || user?.email || "Account";
  const initials =
    display
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";
  const activeWorkspace = tenants.find((t) => t.id === activeTenantId);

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
    <>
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
          {tenants.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Building2Icon />
                  <span className="min-w-0 flex-1 truncate">
                    {activeWorkspace?.name ?? "Workspace"}
                  </span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-52">
                  <DropdownMenuRadioGroup
                    value={activeTenantId ?? ""}
                    onValueChange={(value) => {
                      if (value) setTenant(value);
                    }}
                  >
                    {tenants.map((tenant) => (
                      <DropdownMenuRadioItem key={tenant.id} value={tenant.id}>
                        <span className="min-w-0 flex-1 truncate">
                          {tenant.name}
                        </span>
                        {tenant.is_operator ? (
                          <span className="text-xs text-muted-foreground">
                            operator
                          </span>
                        ) : null}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setCreateWorkspaceOpen(true)}>
                    <PlusIcon />
                    New workspace
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => void signOut()}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog
        trigger={null}
        open={createWorkspaceOpen}
        onOpenChange={setCreateWorkspaceOpen}
      />
    </>
  );
}

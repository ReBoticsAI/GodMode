import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpenIcon,
  CodeIcon,
  FileTextIcon,
  GlobeIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  MonitorIcon,
  NetworkIcon,
  PlusIcon,
  SettingsIcon,
  ShieldIcon,
  StoreIcon,
  VaultIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { openChatShellSurface } from "@/components/chat-shell/ChatShellSurfaceHost";
import {
  useOptionalCollaborationCanvas,
  type CollaborationCanvasKind,
} from "@/components/chat-shell/collaboration-canvas-context";
import { useOptionalChatShellChrome } from "@/components/chat-shell/chat-shell-chrome-context";
import {
  ADMIN_PATH,
  MARKETPLACE_PATH,
  PLATFORM_VAULT_PATH,
  SETTINGS_PATH,
  STRUCTURE_PATH,
  VAULT_PATH,
  WIKI_PATH,
  platformVaultHref,
} from "@/lib/navigation";
import { useTenant } from "@/lib/tenant-context";
import { isVisitorUser, VISITOR_APPS } from "@/lib/visitor-capabilities";
import { cn } from "@/lib/utils";

type AppEntry = {
  label: string;
  path: string;
  icon: LucideIcon;
  /** When set, open as chat-shell sheet instead of a full route. */
  surfaceDetail?: { vault?: string; sub?: string; tab?: string };
};

type AppGroup = {
  title: string;
  description?: string;
  apps: AppEntry[];
};

/**
 * Platform / install apps for the shell drawer.
 * Personal Calendar and Tasks live on the persona (Home) Profile tabs and
 * share the same user SoR as legacy /calendar and /tasks routes. Do not list
 * them here (avoids a second Calendar stacked over Profile).
 */
const APP_GROUPS: AppGroup[] = [
  {
    title: "Workspace",
    description: "Shared knowledge and structure for this install.",
    apps: [
      { label: "Wiki", path: WIKI_PATH, icon: BookOpenIcon },
      { label: "Structure", path: STRUCTURE_PATH, icon: NetworkIcon },
      { label: "Marketplace", path: MARKETPLACE_PATH, icon: StoreIcon },
    ],
  },
  {
    title: "Vaults",
    apps: [
      { label: "Personal Vault", path: VAULT_PATH, icon: VaultIcon },
      {
        label: "Platform Vault",
        path: PLATFORM_VAULT_PATH,
        icon: VaultIcon,
        surfaceDetail: { vault: "inference", sub: "subscriptions" },
      },
      {
        label: "API keys",
        path: platformVaultHref("api-keys"),
        icon: KeyRoundIcon,
        surfaceDetail: { vault: "inference", sub: "api-keys" },
      },
    ],
  },
  {
    title: "Admin",
    apps: [
      { label: "Settings", path: SETTINGS_PATH, icon: SettingsIcon },
      {
        label: "Inference supply",
        path: `${ADMIN_PATH}?tab=inference`,
        icon: ShieldIcon,
        surfaceDetail: { tab: "inference" },
      },
      { label: "Admin", path: ADMIN_PATH, icon: ShieldIcon },
    ],
  },
];

const KIND_ICON: Record<CollaborationCanvasKind, LucideIcon> = {
  document: FileTextIcon,
  code: CodeIcon,
  image: FileTextIcon,
  video: FileTextIcon,
  audio: FileTextIcon,
  browser: GlobeIcon,
  computer: MonitorIcon,
};

export function ChatAppsMenu({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const canvas = useOptionalCollaborationCanvas();
  const chrome = useOptionalChatShellChrome();
  const { user } = useTenant();
  const visitor = isVisitorUser(user);

  const openApp = (entry: AppEntry) => {
    setOpen(false);
    const opened = openChatShellSurface({
      path: entry.path,
      detail: entry.surfaceDetail,
    });
    if (!opened) navigate(entry.path);
  };

  const openVisitorResource = (resourceId: string) => {
    setOpen(false);
    chrome?.openPublicResourceDrawer(resourceId);
  };

  const openCanvasTab = (tabId?: string, kind?: CollaborationCanvasKind) => {
    setOpen(false);
    if (!canvas) return;
    if (tabId) {
      canvas.focusTab(tabId);
      return;
    }
    canvas.openCanvas({ kind: kind ?? "document" });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className={cn(className)} />
        }
      >
        <LayoutGridIcon data-icon="inline-start" />
        Apps
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Apps</DialogTitle>
          <DialogDescription>
            {visitor
              ? "Public GodMode resources open read-only in the shell drawer."
              : "Platform surfaces open in the shell drawer. Calendar and Tasks live under your name in the Directory (Profile tabs on your twin)."}
          </DialogDescription>
        </DialogHeader>
        {visitor ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {VISITOR_APPS.map((entry) => {
              const Icon =
                entry.label === "Wiki" ? BookOpenIcon : StoreIcon;
              return (
                <Button
                  key={entry.resourceId}
                  variant="outline"
                  className="h-auto flex-col gap-2 py-4"
                  onClick={() => openVisitorResource(entry.resourceId)}
                >
                  <Icon />
                  <span>{entry.label}</span>
                </Button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <div className="px-0.5">
                <p className="text-sm font-medium">Canvas</p>
                <p className="text-xs text-muted-foreground">
                  Open collaboration tabs (Browser, Computer, Document, and
                  more).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Button
                  variant="outline"
                  className="h-auto flex-col gap-2 py-4"
                  onClick={() => openCanvasTab(undefined, "document")}
                >
                  <PlusIcon />
                  <span>New canvas</span>
                </Button>
                <Button
                  variant="outline"
                  className="h-auto flex-col gap-2 py-4"
                  onClick={() => openCanvasTab(undefined, "browser")}
                >
                  <GlobeIcon />
                  <span>Browser</span>
                </Button>
                <Button
                  variant="outline"
                  className="h-auto flex-col gap-2 py-4"
                  onClick={() => openCanvasTab(undefined, "computer")}
                >
                  <MonitorIcon />
                  <span>Computer</span>
                </Button>
                {(canvas?.tabs ?? []).map((tab) => {
                  const Icon = KIND_ICON[tab.kind] ?? FileTextIcon;
                  return (
                    <Button
                      key={tab.id}
                      variant={
                        tab.id === canvas?.activeTabId ? "default" : "outline"
                      }
                      className="h-auto flex-col gap-2 py-4"
                      onClick={() => openCanvasTab(tab.id)}
                    >
                      <Icon />
                      <span className="max-w-full truncate">{tab.title}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
            {APP_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-2">
                <Separator />
                <div className="px-0.5">
                  <p className="text-sm font-medium">{group.title}</p>
                  {group.description ? (
                    <p className="text-xs text-muted-foreground">
                      {group.description}
                    </p>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {group.apps.map((entry) => {
                    const Icon = entry.icon;
                    return (
                      <Button
                        key={`${entry.label}:${entry.path}`}
                        variant="outline"
                        className="h-auto flex-col gap-2 py-4"
                        onClick={() => openApp(entry)}
                      >
                        <Icon />
                        <span>{entry.label}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

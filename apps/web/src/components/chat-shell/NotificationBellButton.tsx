import { BellIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIntelligence } from "@/lib/intelligence-context";
import { useToastNotifications } from "@/lib/toast-notification-store";
import { openChatShellSurface } from "./ChatShellSurfaceHost";

/** Header bell for the unified notification drawer and toast-backed feed. */
export function NotificationBellButton() {
  const { notificationsUnread } = useIntelligence();
  const toastItems = useToastNotifications();
  const toastUnread = toastItems.filter(
    (item) => !item.read_at && !item.serverNotificationId
  ).length;
  const total = notificationsUnread + toastUnread;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="relative"
      aria-label="Notifications"
      title={
        total > 0
          ? `${total} unread ${total === 1 ? "notification" : "notifications"}`
          : "Notifications"
      }
      onClick={() => openChatShellSurface({ tab: "notifications" })}
    >
      <BellIcon />
      {total > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground"
        >
          {total > 9 ? "9+" : total}
        </span>
      ) : null}
    </Button>
  );
}

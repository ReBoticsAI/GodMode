import { PanelsTopLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChatShellChrome } from "./chat-shell-chrome-context";
import { useOptionalCollaborationCanvas } from "./collaboration-canvas-context";
import { useTenant } from "@/lib/tenant-context";
import { isVisitorUser } from "@/lib/visitor-capabilities";

/** Replaces the old Apps dialog with a direct route into the unified Canvas tab. */
export function ChatCanvasButton() {
  const { user } = useTenant();
  const { openCanvasDrawer } = useChatShellChrome();
  const canvas = useOptionalCollaborationCanvas();

  if (isVisitorUser(user)) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label="Open canvas"
      onClick={() => {
        if (!canvas?.tabs.length) {
          canvas?.openCanvas({ kind: "document" });
        }
        openCanvasDrawer();
      }}
    >
      <PanelsTopLeftIcon data-icon="inline-start" />
      Canvas
    </Button>
  );
}

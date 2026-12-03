import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BotIcon, LayoutPanelLeftIcon, PanelsTopLeftIcon } from "lucide-react";
import { GODMODE_POSITIONING } from "@/lib/product-copy";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStartTour: () => void;
};

export function NewUserOnboardingDialog({ open, onOpenChange, onStartTour }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Welcome to your Command Center</DialogTitle>
          <DialogDescription>{GODMODE_POSITIONING}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <LayoutPanelLeftIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="text-foreground">Directory</strong> holds Digital You,
              Vault, Marketplace, and the structure you grow.
            </span>
          </li>
          <li className="flex gap-2">
            <BotIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="text-foreground">Intelligence</strong> grows GodMode from
              chat. Ask it to create departments, agents, and plugins.
            </span>
          </li>
          <li className="flex gap-2">
            <PanelsTopLeftIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="text-foreground">Drawer</strong> opens Page, Context, and
              Canvas (Write, Browser, Computer) beside the conversation.
            </span>
          </li>
        </ul>
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            onClick={() => {
              onOpenChange(false);
              onStartTour();
            }}
          >
            Tour with Intelligence
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Explore on my own
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

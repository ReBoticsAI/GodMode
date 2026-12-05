import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Shared className merge utility for plugin web bundles. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export { StructureTabGroupPage } from "../../../apps/web/src/components/StructureTabGroupPage.js";
export { Page, PageHeader } from "../../../apps/web/src/components/PageHeader.js";
export { FlowCanvas } from "../../../apps/web/src/components/flow/FlowCanvas.js";
export { FlowWorkspace } from "../../../apps/web/src/components/flow/FlowWorkspace.js";

/** Curated host shadcn presentational UI (same components as apps/web). */
export { Button, buttonVariants } from "../../../apps/web/src/components/ui/button.js";
export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
} from "../../../apps/web/src/components/ui/card.js";
export {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from "../../../apps/web/src/components/ui/empty.js";
export { Badge, badgeVariants } from "../../../apps/web/src/components/ui/badge.js";
export {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertAction,
} from "../../../apps/web/src/components/ui/alert.js";
export { Separator } from "../../../apps/web/src/components/ui/separator.js";
export { Skeleton } from "../../../apps/web/src/components/ui/skeleton.js";
export {
  Surface,
  SurfaceHeader,
  SurfaceBody,
  SurfaceFooter,
  SurfaceInset,
} from "../../../apps/web/src/components/ui/surface.js";
export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../../../apps/web/src/components/ui/tabs.js";
export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "../../../apps/web/src/components/ui/dialog.js";
export { Input } from "../../../apps/web/src/components/ui/input.js";
export { Label } from "../../../apps/web/src/components/ui/label.js";
export { Switch } from "../../../apps/web/src/components/ui/switch.js";
export { ScrollArea, ScrollBar } from "../../../apps/web/src/components/ui/scroll-area.js";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../../apps/web/src/components/ui/select.js";
export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
} from "../../../apps/web/src/components/ui/table.js";
export {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "../../../apps/web/src/components/ui/tooltip.js";

/** AI Elements chat primitives (same components as apps/web). */
export {
  Message,
  MessageGroup,
  MessageAvatar,
  MessageContent,
  MessageHeader,
  MessageFooter,
} from "../../../apps/web/src/components/ui/message.js";
export {
  Bubble,
  BubbleGroup,
  BubbleContent,
  BubbleReactions,
} from "../../../apps/web/src/components/ui/bubble.js";
export {
  Marker,
  MarkerIcon,
  MarkerContent,
  markerVariants,
} from "../../../apps/web/src/components/ui/marker.js";
export {
  Trace,
  TraceLine,
  TraceIcon,
  TraceTitle,
  TraceDescription,
  TraceCollapsible,
  TraceCollapsibleTrigger,
  TraceCollapsibleContent,
} from "../../../apps/web/src/components/ui/trace.js";
export {
  CodeBlock,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockContent,
  CodeBlockLine,
  CodeBlockFooter,
} from "../../../apps/web/src/components/ui/code-block.js";
export {
  Attachment,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentContent,
  AttachmentTitle,
  AttachmentDescription,
  AttachmentActions,
  AttachmentAction,
  AttachmentTrigger,
} from "../../../apps/web/src/components/ui/attachment.js";
export {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
} from "../../../apps/web/src/components/ui/message-scroller.js";

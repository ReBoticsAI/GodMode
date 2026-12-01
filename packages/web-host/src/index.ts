import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Shared className merge utility for plugin web bundles. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export { StructureTabGroupPage } from "../../../apps/web/src/components/StructureTabGroupPage.js";
export { FlowCanvas, type FlowCanvasProps } from "../../../apps/web/src/components/flow/FlowCanvas.js";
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
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../../../apps/web/src/components/ui/tabs.js";
export { Input } from "../../../apps/web/src/components/ui/input.js";
export { Label } from "../../../apps/web/src/components/ui/label.js";
export { Textarea } from "../../../apps/web/src/components/ui/textarea.js";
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
export { Switch } from "../../../apps/web/src/components/ui/switch.js";
export { Checkbox } from "../../../apps/web/src/components/ui/checkbox.js";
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
export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "../../../apps/web/src/components/ui/dropdown-menu.js";
export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
} from "../../../apps/web/src/components/ui/field.js";
export {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "../../../apps/web/src/components/ui/collapsible.js";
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
export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
} from "../../../apps/web/src/components/ui/sheet.js";
export { Page, PageHeader } from "../../../apps/web/src/components/PageHeader.js";
export { Spinner } from "../../../apps/web/src/components/ui/spinner.js";
export { Progress } from "../../../apps/web/src/components/ui/progress.js";
export { Avatar, AvatarImage, AvatarFallback } from "../../../apps/web/src/components/ui/avatar.js";
export { Breadcrumb, BreadcrumbList, BreadcrumbItem, BreadcrumbLink, BreadcrumbPage, BreadcrumbSeparator, BreadcrumbEllipsis } from "../../../apps/web/src/components/ui/breadcrumb.js";
export { Toggle } from "../../../apps/web/src/components/ui/toggle.js";
export { ToggleGroup, ToggleGroupItem } from "../../../apps/web/src/components/ui/toggle-group.js";
export { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "../../../apps/web/src/components/ui/accordion.js";
export { InputGroup, InputGroupAddon, InputGroupInput } from "../../../apps/web/src/components/ui/input-group.js";
export { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent } from "../../../apps/web/src/components/ui/chart.js";
export { Toaster as SonnerToaster } from "../../../apps/web/src/components/ui/sonner.js";
import {
  AppWindowIcon,
  BotIcon,
  BookOpenIcon,
  BoxesIcon,
  BrainIcon,
  CableIcon,
  CalendarDaysIcon,
  ContactIcon,
  CpuIcon,
  DatabaseIcon,
  DollarSignIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderIcon,
  GitBranchIcon,
  HomeIcon,
  LayersIcon,
  LayoutGridIcon,
  ListTodoIcon,
  MessageCircleIcon,
  NetworkIcon,
  PanelsTopLeftIcon,
  RadioIcon,
  ReceiptIcon,
  ScaleIcon,
  ScrollTextIcon,
  SettingsIcon,
  Share2Icon,
  ShieldCheckIcon,
  ShieldIcon,
  StoreIcon,
  TerminalIcon,
  UserRoundIcon,
  VaultIcon,
  WalletIcon,
  WorkflowIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import { FEATURE_SECTION_RESOURCE_PREFIX } from "@/lib/public-resources";

export const FEATURE_RESOURCE_PREFIX = "site:features:";

const FEATURE_SECTION_ICONS: Record<string, LucideIcon> = {
  hubs: BoxesIcon,
  "platform-and-agents": BotIcon,
  "knowledge-and-memory": BrainIcon,
  productivity: ListTodoIcon,
  "social-and-extension": Share2Icon,
  "chat-modes-and-commands": MessageCircleIcon,
};

const RESOURCE_ICONS: Record<string, LucideIcon> = {
  "site:overview": HomeIcon,
  "site:features": LayoutGridIcon,
  "site:marketplace": StoreIcon,
  "site:pricing": DollarSignIcon,
  "site:downloads": DownloadIcon,
  "site:security": ShieldIcon,
  "site:contact": ContactIcon,
  "site:terms": ScaleIcon,
  "site:refunds": ReceiptIcon,
  "site:privacy": BookOpenIcon,
  "site:github": ExternalLinkIcon,
};

const FEATURE_ICONS: Record<string, LucideIcon> = {
  "admin-updates": ShieldCheckIcon,
  "agent-mode": CpuIcon,
  agents: BotIcon,
  artifacts: FileTextIcon,
  "ask-mode": MessageCircleIcon,
  automations: WorkflowIcon,
  bank: WalletIcon,
  calendar: CalendarDaysIcon,
  "chat-panel": PanelsTopLeftIcon,
  "cli-harness-agents": TerminalIcon,
  "coding-stage": TerminalIcon,
  connector: CableIcon,
  contacts: ContactIcon,
  "cursor-cloud": CpuIcon,
  desktop: AppWindowIcon,
  "digital-you": UserRoundIcon,
  "dms-and-channels": MessageCircleIcon,
  "git-github-plugins": GitBranchIcon,
  "godmode-inference": CpuIcon,
  "godmode-overview": BoxesIcon,
  "harness-profiles": LayersIcon,
  "home-hub": HomeIcon,
  "inference-model-catalog": CpuIcon,
  intelligence: BotIcon,
  marketplace: StoreIcon,
  memory: BrainIcon,
  "model-harness-profiles": LayersIcon,
  "model-picker": CpuIcon,
  notifications: RadioIcon,
  "objecttype-records": DatabaseIcon,
  "personal-tools": WrenchIcon,
  "plan-mode": WorkflowIcon,
  "plugin-pipeline": NetworkIcon,
  reflection: BrainIcon,
  rules: ScrollTextIcon,
  settings: SettingsIcon,
  "shared-and-marketplace": StoreIcon,
  shared: Share2Icon,
  skills: WrenchIcon,
  "slash-commands": TerminalIcon,
  structure: WorkflowIcon,
  support: MessageCircleIcon,
  tasks: ListTodoIcon,
  tools: WrenchIcon,
  "vault-oauth-subscriptions": VaultIcon,
  vault: VaultIcon,
  wiki: BookOpenIcon,
  "workspace-structure": WorkflowIcon,
};

/** Icon for a public Directory row, keeping the marketing site's visual language. */
export function publicResourceIcon(resourceId: string): LucideIcon {
  const exact = RESOURCE_ICONS[resourceId];
  if (exact) return exact;
  if (resourceId.startsWith(FEATURE_SECTION_RESOURCE_PREFIX)) {
    const slug = resourceId.slice(FEATURE_SECTION_RESOURCE_PREFIX.length);
    return FEATURE_SECTION_ICONS[slug] ?? FolderIcon;
  }
  if (resourceId.startsWith(FEATURE_RESOURCE_PREFIX)) {
    const slug = resourceId.slice(FEATURE_RESOURCE_PREFIX.length);
    return FEATURE_ICONS[slug] ?? FileTextIcon;
  }
  return FileTextIcon;
}

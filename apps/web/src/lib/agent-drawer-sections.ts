export const AGENT_DRAWER_SECTIONS = [
  { id: "tasks", label: "Tasks" },
  { id: "calendar", label: "Calendar" },
  { id: "workflows", label: "Workflows" },
  { id: "hooks", label: "Hooks" },
  { id: "schedules", label: "Schedules" },
  { id: "events", label: "Events" },
  { id: "benchmarks", label: "Benchmarks" },
  { id: "knowledge", label: "Knowledge" },
  { id: "graph", label: "Graph" },
  { id: "profile", label: "Profile" },
] as const;

export type AgentDrawerSection = (typeof AGENT_DRAWER_SECTIONS)[number]["id"];

/** Surface tabs that have a matching section in the Agent drawer. */
export function agentDrawerSectionForTab(tab: string): AgentDrawerSection | null {
  switch (tab) {
    case "tasks":
    case "calendar":
    case "workflows":
    case "hooks":
    case "schedules":
    case "events":
    case "benchmarks":
    case "knowledge":
      return tab;
    default:
      return null;
  }
}

/** Shared bench agent identity helpers (no imports from other bench modules). */

export const INTELLIGENCE_AGENT_ID = "intelligence";

export function normalizeBenchAgentId(agentId?: string | null): string {
  const id = String(agentId ?? "").trim();
  return id || INTELLIGENCE_AGENT_ID;
}

export function isIntelligenceBenchAgent(
  agentId?: string | null
): boolean {
  return normalizeBenchAgentId(agentId) === INTELLIGENCE_AGENT_ID;
}

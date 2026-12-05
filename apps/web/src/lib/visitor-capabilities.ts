/**
 * Visitor capabilities for the chat-first public shell.
 *
 * Visitors are temporary users with a real session but no product workspace.
 * This module is the single UI-side policy source. Bridge must enforce the
 * same agent and model limits server-side.
 */

export const VISITOR_AGENT_ID = "intelligence";
export const VISITOR_MODEL_LABEL = "GodMode Inference - Auto";

export type VisitorLikeUser = {
  temporary?: boolean | null;
} | null | undefined;

export function isVisitorUser(user: VisitorLikeUser): boolean {
  return user?.temporary === true;
}

export function canSelectAgent(
  user: VisitorLikeUser,
  agentId: string | null | undefined
): boolean {
  if (!isVisitorUser(user)) return true;
  return agentId === VISITOR_AGENT_ID;
}

export function canSwitchModel(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export function canViewChatHistory(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export function canUseCanvas(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export function canCreateConversation(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export function canChatInChannel(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export function canOpenDocuments(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

/**
 * Registered Graph-derived shell surfaces are product surfaces. Visitors open
 * public resources through the dedicated resource drawer instead.
 */
export function canOpenProductSurface(user: VisitorLikeUser): boolean {
  return !isVisitorUser(user);
}

export type VisitorAppEntry = {
  label: string;
  resourceId: string;
};

/** Apps menu entries shown to visitors. Each opens an existing marketing render. */
export const VISITOR_APPS: readonly VisitorAppEntry[] = [
  { label: "Wiki", resourceId: "site:features:wiki" },
  { label: "Marketplace", resourceId: "site:marketplace" },
] as const;

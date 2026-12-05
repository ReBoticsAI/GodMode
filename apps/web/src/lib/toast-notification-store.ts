/**
 * Toast-backed notification feed.
 *
 * Sonner toasts are ephemeral by design. The chat shell mirrors every toast
 * into this small external store so the header bell and the unified
 * Notifications drawer can show the same history. Server notifications stay
 * authoritative; server-backed toasts are marked with their row id and hidden
 * from the local count to avoid double counting.
 */

import { isValidElement, useSyncExternalStore, type ReactNode } from "react";
import type { ToastT } from "sonner";

export interface ToastNotification {
  id: string;
  source: "toast";
  toastId: string;
  serverNotificationId: string | null;
  category: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

const STORAGE_KEY = "godmode.notifications.toastFeed.v1";
const MAX_ITEMS = 100;
const SERVER_TOAST_PREFIX = "server-notification:";

const EMPTY_SNAPSHOT: ToastNotification[] = [];

function storageKey(scope: string): string {
  return `${STORAGE_KEY}:${scope}`;
}

let scope = "anonymous";

function readStoredItems(): ToastNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ToastNotification => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<ToastNotification>;
      return (
        candidate.source === "toast" &&
        typeof candidate.id === "string" &&
        typeof candidate.title === "string" &&
        typeof candidate.created_at === "string"
      );
    });
  } catch {
    return [];
  }
}

let items = readStoredItems();
const listeners = new Set<() => void>();

function persist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(scope), JSON.stringify(items));
  } catch {
    // Storage can be unavailable in private browsing; the in-memory feed still works.
  }
}

function emit(): void {
  persist();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ToastNotification[] {
  return items;
}

/** Current feed rows, for non-React callers and tests. */
export function getToastNotifications(): ToastNotification[] {
  return getSnapshot();
}

/** Scope the local feed to the signed-in user so toasts do not leak across accounts. */
export function setToastFeedScope(nextScope: string | null): void {
  const normalized = nextScope?.trim() || "anonymous";
  if (normalized === scope) return;
  scope = normalized;
  items = readStoredItems();
  emit();
}

function getServerSnapshot(): ToastNotification[] {
  return EMPTY_SNAPSHOT;
}

/** Subscribe to the toast-backed portion of the notification feed. */
export function useToastNotifications(): ToastNotification[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function toastNotificationUnreadCount(): number {
  return items.filter(
    (item) => !item.read_at && !item.serverNotificationId
  ).length;
}

type RecordToastInput = Omit<
  ToastNotification,
  "id" | "source" | "read_at" | "created_at"
> & {
  id?: string;
};

/** Mirror a toast in the notification feed. Existing ids are updated in place. */
export function recordToastNotification(input: RecordToastInput): void {
  const id = input.id ?? `toast:${input.toastId}`;
  const existing = items.find((item) => item.id === id);
  if (existing) {
    const next: ToastNotification = {
      ...existing,
      category: input.category,
      title: input.title,
      body: input.body,
      link: input.link,
      serverNotificationId: input.serverNotificationId,
    };
    if (
      next.category === existing.category &&
      next.title === existing.title &&
      next.body === existing.body &&
      next.link === existing.link &&
      next.serverNotificationId === existing.serverNotificationId
    ) {
      return;
    }
    items = items.map((item) => (item.id === id ? next : item));
    emit();
    return;
  }

  items = [
    {
      ...input,
      id,
      source: "toast" as const,
      read_at: null,
      created_at: new Date().toISOString(),
    },
    ...items,
  ]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_ITEMS);
  emit();
}

type ToastTextNode = ReactNode | (() => ReactNode);

function textFromReactNode(node: ToastTextNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (typeof node === "function") return textFromReactNode(node());
  if (Array.isArray(node)) {
    return node.map((child) => textFromReactNode(child)).filter(Boolean).join(" ");
  }
  if (isValidElement(node)) {
    const props = node.props as { children?: ToastTextNode };
    return textFromReactNode(props.children);
  }
  return "";
}

/** Convert a Sonner toast into a notification feed row. */
export function recordToastFromSonner(toast: ToastT): boolean {
  const toastId = String(toast.id);
  // Loading toasts are placeholders. The success/error update reuses the id.
  if (toast.type === "loading" || toast.delete) return false;

  const title =
    textFromReactNode(toast.title) || textFromReactNode(toast.jsx).trim();
  if (!title) return false;

  const body = textFromReactNode(toast.description).trim();
  const category =
    toast.type === "success" ||
    toast.type === "info" ||
    toast.type === "warning" ||
    toast.type === "error"
      ? toast.type
      : "toast";
  const maybeLink = (toast as unknown as { link?: unknown }).link;
  const link = typeof maybeLink === "string" ? maybeLink || null : null;

  recordToastNotification({
    toastId,
    serverNotificationId: toastId.startsWith(SERVER_TOAST_PREFIX)
      ? toastId.slice(SERVER_TOAST_PREFIX.length)
      : null,
    category,
    title,
    body: body || null,
    link,
  });
  return true;
}

export function markToastNotificationRead(id: string): void {
  items = items.map((item) =>
    item.id === id
      ? { ...item, read_at: item.read_at ?? new Date().toISOString() }
      : item
  );
  emit();
}

export function markAllToastNotificationsRead(): void {
  const now = new Date().toISOString();
  items = items.map((item) => ({
    ...item,
    read_at: item.read_at ?? now,
  }));
  emit();
}

export function removeToastNotification(id: string): void {
  items = items.filter((item) => item.id !== id);
  emit();
}

export function clearToastNotifications(): void {
  items = [];
  emit();
}

import { beforeEach, describe, expect, it } from "vitest";
import type { ToastT } from "sonner";
import {
  clearToastNotifications,
  getToastNotifications,
  markAllToastNotificationsRead,
  recordToastFromSonner,
  toastNotificationUnreadCount,
} from "../toast-notification-store";

function sonnerToast(partial: Partial<ToastT> & Pick<ToastT, "id">): ToastT {
  return partial as ToastT;
}

describe("toast notification feed", () => {
  beforeEach(() => {
    clearToastNotifications();
  });

  it("mirrors visible toasts into the notification feed", () => {
    expect(
      recordToastFromSonner(
        sonnerToast({
          id: "toast-1",
          type: "success",
          title: "Billing settings saved",
          description: "Your changes are live.",
        })
      )
    ).toBe(true);

    const rows = getToastNotifications();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "toast:toast-1",
      source: "toast",
      category: "success",
      title: "Billing settings saved",
      body: "Your changes are live.",
      read_at: null,
      serverNotificationId: null,
    });
    expect(toastNotificationUnreadCount()).toBe(1);
  });

  it("skips loading placeholders and updates the same toast on success", () => {
    expect(
      recordToastFromSonner(
        sonnerToast({ id: "promise-1", type: "loading", title: "Saving…" })
      )
    ).toBe(false);
    expect(getToastNotifications()).toHaveLength(0);

    expect(
      recordToastFromSonner(
        sonnerToast({
          id: "promise-1",
          type: "success",
          title: "Saved",
          description: "Done",
        })
      )
    ).toBe(true);
    expect(getToastNotifications()).toMatchObject([
      { id: "toast:promise-1", title: "Saved", category: "success" },
    ]);
  });

  it("links server-backed toasts to their durable row and excludes them from local unread", () => {
    recordToastFromSonner(
      sonnerToast({
        id: "server-notification:row-1",
        type: "default",
        title: "Release available",
      })
    );

    expect(getToastNotifications()[0]).toMatchObject({
      serverNotificationId: "row-1",
    });
    expect(toastNotificationUnreadCount()).toBe(0);
  });

  it("marks local toast rows read without needing the server", () => {
    recordToastFromSonner(sonnerToast({ id: "toast-2", title: "Copied" }));
    expect(toastNotificationUnreadCount()).toBe(1);

    markAllToastNotificationsRead();

    expect(toastNotificationUnreadCount()).toBe(0);
    expect(getToastNotifications()[0]?.read_at).toBeTruthy();
  });
});

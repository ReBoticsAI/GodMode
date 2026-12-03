---
slug: notifications
title: "Notifications"
section: "Productivity"
location: "Shell chrome → Notifications"
summary: "Platform alerts, including signed-release availability."
---
# Notifications

![Notifications screen in GodMode](/features/notifications.png)

Architecture: `docs/architecture/index.md`. Naming: `docs/NAMING.md`.

Notifications list platform alerts, including deduplicated signed-release availability. In the chat-first shell, open them from the header bell into the unified right drawer. The bell badge covers unread hub rows and unread toast-backed entries. Every visible toast is mirrored into the drawer list, so a transient toast can be reviewed later. Server notification toasts keep their row id and offer a **View notifications** action that opens the same drawer, without double counting.

On Cloud, durable notification rows live on the host **Users** hub database (`Users.sqlite`). Toast-backed rows stay local to the browser.

## Where to open

Header **bell** in the chat-first shell (opens the unified drawer). Legacy `/notifications` redirects when present on your build.

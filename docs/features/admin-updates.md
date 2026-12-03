---
slug: admin-updates
title: "Admin Updates"
section: "Platform and agents"
location: "Directory → Admin → Updates (legacy `/settings/admin?tab=updates` redirects)"
summary: "Stable/nightly channels, signed release checks, defer/skip, host-supervisor apply."
---

# Admin Updates

Architecture: `docs/architecture/releases.md`. Naming: `docs/NAMING.md`.

Admins choose a release channel (stable or nightly), review signed release availability, and defer or skip updates. When a host supervisor is installed, apply can restart services into the new package.

## Where to open

Directory → **Admin** → **Updates**. Legacy `/settings/admin?tab=updates` redirects into the drawer.

## Agent notes

- Prefer reading release notifications from the platform alerts surface.
- Do not claim an update applied unless the host supervisor status confirms it.

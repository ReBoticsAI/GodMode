---
slug: objecttype-records
title: "ObjectType Records"
section: "Social and extension"
location: "Directory → Records · per-ObjectType pages (legacy `/records/:objectType` deep links)"
summary: "Metadata-driven list/form pages and declared actions for core and plugins."
---
# ObjectType Records

![ObjectType Records screen in GodMode](/features/objecttype-records.png)

Architecture: `docs/architecture/metadata-kernel.md`. Naming: `docs/NAMING.md`.

ObjectType Records are metadata-driven list and form pages with declared actions for core and installed-plugin domains. Plugins extend GodMode by registering ObjectTypes against the kernel instead of forking core.

## Where to open

Directory → **Records** (or a Structure row bound to an ObjectType). Legacy `/records/:objectType` deep links still resolve.

Structure pages can also bind a `StructureNode.object_type` to the Record renderer.

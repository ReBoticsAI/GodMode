import type { CoreDatabase, CoreWikiPage } from "../core-db.js";
import { createRequire } from "node:module";
import { createPage } from "./wiki-service.js";
import { ensurePlatformWikiPages } from "./platform-wiki-seed.js";

const require = createRequire(import.meta.url);

export const WELCOME_WIKI_BODY = [
  "# Welcome to GodMode",
  "",
  "**GodMode is the Command Center where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.**",
  "",
  "You start with **Intelligence** (grows GodMode from chat) and **Digital You** (your twin). The Directory is empty of domain work on purpose.",
  "",
  "Ask Intelligence in chat to grow your first department, agent, or pages. Open the left **Directory** for Calendar, Tasks, Wiki, Vault, and Marketplace. Use the right **drawer** for Page, Context, and Canvas (Write / Browser / Computer).",
  "",
  "Read more: [[godmode-overview]], [[workspace-structure]], [[digital-you]], [[agents]], [[shared-and-marketplace]], [[personal-tools]], [[recursive-self-improvement]].",
  "",
  "Add API keys in **Vault → Inference**, then use **GodMode Inference · Auto** or **User Inference · Auto** once Vault is ready.",
].join("\n");

/** Idempotent: ensure the onboarding welcome page exists for a tenant (Workspace DB). */
export function ensureWelcomeWikiPage(
  workspace: CoreDatabase,
  tenantId: string,
  authorUserId: string
): CoreWikiPage {
  const existing = workspace
    .prepare(
      `SELECT id FROM wiki_pages
       WHERE tenant_id = ? AND slug = 'welcome' AND visibility = 'internal'`
    )
    .get(tenantId) as { id: string } | undefined;

  if (existing) {
    ensurePlatformWikiPages(workspace, tenantId, authorUserId);
    return workspace
      .prepare(`SELECT * FROM wiki_pages WHERE id = ?`)
      .get(existing.id) as CoreWikiPage;
  }

  const page = createPage(
    {
      tenantId,
      authorUserId,
      title: "Welcome to GodMode",
      bodyMarkdown: WELCOME_WIKI_BODY,
      space: "onboarding",
      visibility: "internal",
      slug: "welcome",
    },
    workspace
  );
  ensurePlatformWikiPages(workspace, tenantId, authorUserId);
  return page;
}

/**
 * Backfill welcome pages for tenants that predate correct wiki seeding.
 * `cloud` is used only to list tenants; writes go to each Workspace DB.
 */
export function backfillWelcomeWikiPages(cloud: CoreDatabase): void {
  const tenants = cloud
    .prepare(`SELECT id, owner_user_id FROM tenants`)
    .all() as Array<{ id: string; owner_user_id: string }>;
  for (const t of tenants) {
    try {
      // Dynamic require avoids core-db ↔ tenant-registry import cycle at load time.
      const { getTenantDb } = require("../tenant-registry.js") as typeof import("../tenant-registry.js");
      ensureWelcomeWikiPage(
        getTenantDb(t.id) as CoreDatabase,
        t.id,
        t.owner_user_id
      );
    } catch {
      /* skip broken rows */
    }
  }
}

import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import {
  getSecretRowInAccountScope,
  listSecrets,
} from "./agents/agents-db.js";
import { ensureNotebookWorkspaceSchema } from "./notebook-workspace-migrate.js";
import { getPageById, listPages, type WikiScope } from "./wiki-service.js";

type SqliteDb = Database.Database;

export type NotebookSourceKind =
  | "wiki_page"
  | "vault_secret"
  | "record"
  | "plugin";

export interface NotebookRow {
  id: string;
  tenant_id: string;
  user_id: string;
  title: string;
  chat_session_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotebookSourceRow {
  id: string;
  notebook_id: string;
  source_kind: NotebookSourceKind;
  source_id: string;
  label: string | null;
  created_at: string;
}

export interface NotebookNoteRow {
  id: string;
  notebook_id: string;
  title: string;
  body_markdown: string;
  created_at: string;
  updated_at: string;
}

export class NotebookError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function ensureSchema(db: SqliteDb): void {
  ensureNotebookWorkspaceSchema(db);
}

export function listNotebooks(
  db: SqliteDb,
  opts: { tenantId: string; userId: string }
): NotebookRow[] {
  ensureSchema(db);
  return db
    .prepare(
      `SELECT * FROM notebooks
       WHERE tenant_id = ? AND user_id = ?
       ORDER BY updated_at DESC`
    )
    .all(opts.tenantId, opts.userId) as NotebookRow[];
}

export function getNotebook(
  db: SqliteDb,
  id: string,
  opts: { tenantId: string; userId: string }
): NotebookRow {
  ensureSchema(db);
  const row = db
    .prepare(
      `SELECT * FROM notebooks WHERE id = ? AND tenant_id = ? AND user_id = ?`
    )
    .get(id, opts.tenantId, opts.userId) as NotebookRow | undefined;
  if (!row) throw new NotebookError(404, "Notebook not found");
  return row;
}

export function createNotebook(
  db: SqliteDb,
  opts: { tenantId: string; userId: string; title: string }
): NotebookRow {
  ensureSchema(db);
  const title = opts.title.trim() || "Untitled notebook";
  const id = randomUUID();
  db.prepare(
    `INSERT INTO notebooks (id, tenant_id, user_id, title)
     VALUES (?, ?, ?, ?)`
  ).run(id, opts.tenantId, opts.userId, title);
  return getNotebook(db, id, opts);
}

export function updateNotebook(
  db: SqliteDb,
  id: string,
  opts: {
    tenantId: string;
    userId: string;
    title?: string;
    chatSessionId?: string | null;
  }
): NotebookRow {
  const existing = getNotebook(db, id, opts);
  const title =
    opts.title !== undefined ? opts.title.trim() || existing.title : existing.title;
  const chatSessionId =
    opts.chatSessionId !== undefined
      ? opts.chatSessionId
      : existing.chat_session_id;
  db.prepare(
    `UPDATE notebooks
        SET title = ?, chat_session_id = ?, updated_at = datetime('now')
      WHERE id = ?`
  ).run(title, chatSessionId, id);
  return getNotebook(db, id, opts);
}

/** Stamp ai_chats.notebook_id when binding a chat session (v55+). */
export function bindNotebookChatSession(
  db: SqliteDb,
  notebookId: string,
  chatSessionId: string
): void {
  ensureSchema(db);
  try {
    db.prepare(`UPDATE ai_chats SET notebook_id = ? WHERE id = ?`).run(
      notebookId,
      chatSessionId
    );
  } catch {
    /* notebook_id column added in v55; ignore on older in-memory fixtures */
  }
}

export function deleteNotebook(
  db: SqliteDb,
  id: string,
  opts: { tenantId: string; userId: string }
): void {
  getNotebook(db, id, opts);
  db.prepare(`DELETE FROM notebooks WHERE id = ?`).run(id);
}

export function listNotebookSources(
  db: SqliteDb,
  notebookId: string,
  opts: { tenantId: string; userId: string }
): NotebookSourceRow[] {
  getNotebook(db, notebookId, opts);
  return db
    .prepare(
      `SELECT * FROM notebook_sources
       WHERE notebook_id = ?
       ORDER BY created_at DESC`
    )
    .all(notebookId) as NotebookSourceRow[];
}

function assertSourceAcl(opts: {
  db: SqliteDb;
  sourceKind: NotebookSourceKind;
  sourceId: string;
  tenantId: string;
  userId: string;
  wikiScope: WikiScope;
}): { label: string } {
  const { sourceKind, sourceId } = opts;
  if (sourceKind === "wiki_page") {
    const page = getPageById(sourceId, opts.db);
    if (!page) throw new NotebookError(404, "Wiki page not found");
    const allowed =
      page.visibility === "external" ||
      opts.wikiScope.tenantIds.includes(page.tenant_id);
    if (!allowed) {
      throw new NotebookError(403, "Wiki page is not visible in this workspace");
    }
    return { label: page.title };
  }
  if (sourceKind === "vault_secret") {
    const secret = getSecretRowInAccountScope(
      opts.db,
      sourceId,
      opts.userId
    );
    if (!secret) throw new NotebookError(404, "Vault item not found");
    // Notebook grants may include user-scope secrets the signed-in owner chose.
    if (
      secret.owner_kind === "user" ||
      secret.owner_kind === "platform" ||
      secret.owner_kind === "agent"
    ) {
      return { label: secret.name };
    }
    throw new NotebookError(403, "Vault item cannot be granted");
  }
  if (sourceKind === "record" || sourceKind === "plugin") {
    return { label: `${sourceKind}:${sourceId}` };
  }
  throw new NotebookError(400, `Unsupported source kind: ${sourceKind}`);
}

export function addNotebookSource(
  db: SqliteDb,
  notebookId: string,
  opts: {
    tenantId: string;
    userId: string;
    sourceKind: NotebookSourceKind;
    sourceId: string;
    label?: string | null;
    wikiScope: WikiScope;
  }
): NotebookSourceRow {
  getNotebook(db, notebookId, opts);
  const resolved = assertSourceAcl({
    db,
    sourceKind: opts.sourceKind,
    sourceId: opts.sourceId,
    tenantId: opts.tenantId,
    userId: opts.userId,
    wikiScope: opts.wikiScope,
  });
  const id = randomUUID();
  const label = (opts.label?.trim() || resolved.label).slice(0, 240);
  try {
    db.prepare(
      `INSERT INTO notebook_sources
         (id, notebook_id, source_kind, source_id, label)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, notebookId, opts.sourceKind, opts.sourceId, label);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE/i.test(msg)) {
      throw new NotebookError(409, "Source already granted to this notebook");
    }
    throw err;
  }
  db.prepare(
    `UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?`
  ).run(notebookId);
  return db
    .prepare(`SELECT * FROM notebook_sources WHERE id = ?`)
    .get(id) as NotebookSourceRow;
}

export function removeNotebookSource(
  db: SqliteDb,
  notebookId: string,
  sourceRowId: string,
  opts: { tenantId: string; userId: string }
): void {
  getNotebook(db, notebookId, opts);
  const result = db
    .prepare(
      `DELETE FROM notebook_sources WHERE id = ? AND notebook_id = ?`
    )
    .run(sourceRowId, notebookId);
  if (result.changes === 0) {
    throw new NotebookError(404, "Notebook source not found");
  }
  db.prepare(
    `UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?`
  ).run(notebookId);
}

export function listNotebookNotes(
  db: SqliteDb,
  notebookId: string,
  opts: { tenantId: string; userId: string }
): NotebookNoteRow[] {
  getNotebook(db, notebookId, opts);
  return db
    .prepare(
      `SELECT * FROM notebook_notes
       WHERE notebook_id = ?
       ORDER BY updated_at DESC`
    )
    .all(notebookId) as NotebookNoteRow[];
}

export function createNotebookNote(
  db: SqliteDb,
  notebookId: string,
  opts: {
    tenantId: string;
    userId: string;
    title?: string;
    bodyMarkdown?: string;
  }
): NotebookNoteRow {
  getNotebook(db, notebookId, opts);
  const id = randomUUID();
  const title = (opts.title ?? "").trim() || "Note";
  const body = opts.bodyMarkdown ?? "";
  db.prepare(
    `INSERT INTO notebook_notes (id, notebook_id, title, body_markdown)
     VALUES (?, ?, ?, ?)`
  ).run(id, notebookId, title, body);
  db.prepare(
    `UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?`
  ).run(notebookId);
  return db
    .prepare(`SELECT * FROM notebook_notes WHERE id = ?`)
    .get(id) as NotebookNoteRow;
}

export function grantedWikiPageIds(
  db: SqliteDb,
  notebookId: string
): string[] {
  ensureSchema(db);
  return (
    db
      .prepare(
        `SELECT source_id FROM notebook_sources
         WHERE notebook_id = ? AND source_kind = 'wiki_page'`
      )
      .all(notebookId) as Array<{ source_id: string }>
  ).map((r) => r.source_id);
}

/** Build grant-scoped wiki prompt text (hard filter; no ungranted pages). */
export function getNotebookWikiOverride(
  db: SqliteDb,
  notebookId: string,
  query: string,
  opts?: { maxChars?: number; topK?: number }
): string {
  const pageIds = grantedWikiPageIds(db, notebookId);
  if (pageIds.length === 0) {
    return "--- Notebook sources ---\n(No wiki pages granted to this notebook.)";
  }
  const maxChars = opts?.maxChars ?? 2400;
  const topK = opts?.topK ?? 6;
  const q = query.trim().toLowerCase();
  const pages = pageIds
    .map((id) => getPageById(id, db))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const scored = pages
    .map((p) => {
      const hay = `${p.title}\n${p.body_markdown}`.toLowerCase();
      let score = 0;
      if (!q) score = 1;
      else {
        for (const token of q.split(/\s+/).filter(Boolean)) {
          if (hay.includes(token)) score += 1;
        }
      }
      return { page: p, score };
    })
    .filter((s) => s.score > 0 || !q)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const lines: string[] = ["--- Notebook granted wiki ---"];
  let chars = lines[0]!.length;
  for (const { page } of scored.length ? scored : pages.slice(0, topK).map((p) => ({ page: p }))) {
    const snippet = page.body_markdown.replace(/\s+/g, " ").trim().slice(0, 280);
    const line = `- [${page.slug}] ${page.title} (id:${page.id}): ${snippet}`;
    if (chars + line.length > maxChars) break;
    lines.push(line);
    chars += line.length;
  }
  return lines.length > 1
    ? lines.join("\n")
    : "--- Notebook granted wiki ---\n(Granted pages have no matching text.)";
}

export function resolveGrantedSource(
  db: SqliteDb,
  notebookId: string,
  opts: {
    sourceKind: NotebookSourceKind;
    sourceId: string;
    userId: string;
    wikiScope: WikiScope;
  }
): { kind: NotebookSourceKind; id: string; label: string; body: string } {
  const grant = db
    .prepare(
      `SELECT * FROM notebook_sources
       WHERE notebook_id = ? AND source_kind = ? AND source_id = ?`
    )
    .get(notebookId, opts.sourceKind, opts.sourceId) as
    | NotebookSourceRow
    | undefined;
  if (!grant) {
    throw new NotebookError(403, "Source is not granted to this notebook");
  }

  if (opts.sourceKind === "wiki_page") {
    const page = getPageById(opts.sourceId, db);
    if (!page) throw new NotebookError(404, "Wiki page not found");
    const allowed =
      page.visibility === "external" ||
      opts.wikiScope.tenantIds.includes(page.tenant_id);
    if (!allowed) throw new NotebookError(403, "Wiki page not visible");
    return {
      kind: "wiki_page",
      id: page.id,
      label: page.title,
      body: page.body_markdown,
    };
  }

  if (opts.sourceKind === "vault_secret") {
    const secret = getSecretRowInAccountScope(
      db,
      opts.sourceId,
      opts.userId
    );
    if (!secret) throw new NotebookError(404, "Vault item not found");
    // Never return the raw secret value into model context by default.
    // Grant read exposes name + metadata only; values stay Vault-gated.
    return {
      kind: "vault_secret",
      id: secret.id,
      label: secret.name,
      body: `Vault item "${secret.name}" (owner=${secret.owner_kind}). Value is not injected into notebook chat; open Vault to manage credentials.`,
    };
  }

  return {
    kind: opts.sourceKind,
    id: opts.sourceId,
    label: grant.label ?? opts.sourceId,
    body: `Granted ${opts.sourceKind} source ${opts.sourceId}.`,
  };
}

/** Candidate wiki pages the user can grant (visible in scope). */
export function listGrantableWikiPages(scope: WikiScope) {
  return listPages(scope).map((p) => ({
    id: p.id,
    title: p.title,
    slug: p.slug,
    space: p.space,
    visibility: p.visibility,
  }));
}

/** Candidate vault items (names only) the user can grant. */
export function listGrantableVaultItems(
  db: SqliteDb,
  userId: string | undefined
) {
  const secrets = listSecrets(db, { kind: "user" }, userId);
  const platform = listSecrets(db, { kind: "platform" }, userId);
  return [...secrets, ...platform].map((s) => ({
    id: s.id,
    name: s.name,
    ownerKind: s.ownerKind,
  }));
}

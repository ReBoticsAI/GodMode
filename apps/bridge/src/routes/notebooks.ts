import { Router } from "express";
import { getCloudDb } from "../core-db.js";
import {
  attachAuthContext,
  requireAuth,
  resolveTenant,
  requireEditorForMutation,
} from "../services/auth/middleware.js";
import { getUserOwnerTenantId } from "../services/user-scope.js";
import { getTenantDb } from "../tenant-registry.js";
import {
  addNotebookSource,
  createNotebook,
  createNotebookNote,
  deleteNotebook,
  getNotebook,
  listGrantableVaultItems,
  listGrantableWikiPages,
  listNotebookNotes,
  listNotebookSources,
  listNotebooks,
  NotebookError,
  removeNotebookSource,
  updateNotebook,
  type NotebookSourceKind,
} from "../services/notebook-service.js";
import type { WikiScope } from "../services/wiki-service.js";

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0]! : value;
}

function resolveScope(userId: string): WikiScope {
  const rows = getCloudDb()
    .prepare(`SELECT tenant_id FROM tenant_memberships WHERE user_id = ?`)
    .all(userId) as Array<{ tenant_id: string }>;
  const tenantIds = rows.map((r) => r.tenant_id);
  const owner = getUserOwnerTenantId(userId);
  if (owner && !tenantIds.includes(owner)) tenantIds.push(owner);
  return { tenantIds };
}

function requireTenantId(req: {
  tenantId?: string;
  user?: { id: string };
}): string {
  const tenantId = req.tenantId ?? getUserOwnerTenantId(req.user!.id);
  if (!tenantId) {
    throw new NotebookError(400, "Workspace required");
  }
  return tenantId;
}

export function createNotebooksRouter(): Router {
  const router = Router();
  router.use(attachAuthContext, requireAuth, resolveTenant, requireEditorForMutation);

  router.get("/", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      res.json({
        notebooks: listNotebooks(db, {
          tenantId,
          userId: req.user!.id,
        }),
      });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const title =
        typeof req.body?.title === "string" ? req.body.title : "Untitled notebook";
      const notebook = createNotebook(db, {
        tenantId,
        userId: req.user!.id,
        title,
      });
      res.status(201).json({ notebook });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/grantables", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const scope = resolveScope(req.user!.id);
      res.json({
        wikiPages: listGrantableWikiPages(scope),
        vaultItems: listGrantableVaultItems(db, req.user!.id),
      });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/:id", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const id = paramId(req.params.id);
      const notebook = getNotebook(db, id, {
        tenantId,
        userId: req.user!.id,
      });
      res.json({
        notebook,
        sources: listNotebookSources(db, id, {
          tenantId,
          userId: req.user!.id,
        }),
        notes: listNotebookNotes(db, id, {
          tenantId,
          userId: req.user!.id,
        }),
      });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.patch("/:id", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const id = paramId(req.params.id);
      const notebook = updateNotebook(db, id, {
        tenantId,
        userId: req.user!.id,
        title: typeof req.body?.title === "string" ? req.body.title : undefined,
        chatSessionId:
          req.body?.chatSessionId === null
            ? null
            : typeof req.body?.chatSessionId === "string"
              ? req.body.chatSessionId
              : undefined,
      });
      res.json({ notebook });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.delete("/:id", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      deleteNotebook(db, paramId(req.params.id), {
        tenantId,
        userId: req.user!.id,
      });
      res.status(204).end();
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/:id/sources", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      res.json({
        sources: listNotebookSources(db, paramId(req.params.id), {
          tenantId,
          userId: req.user!.id,
        }),
      });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/:id/sources", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const sourceKind = String(req.body?.sourceKind ?? "") as NotebookSourceKind;
      const sourceId = String(req.body?.sourceId ?? "").trim();
      if (
        !["wiki_page", "vault_secret", "record", "plugin"].includes(sourceKind)
      ) {
        throw new NotebookError(400, "Invalid sourceKind");
      }
      if (!sourceId) throw new NotebookError(400, "sourceId required");
      const source = addNotebookSource(db, paramId(req.params.id), {
        tenantId,
        userId: req.user!.id,
        sourceKind,
        sourceId,
        label: typeof req.body?.label === "string" ? req.body.label : null,
        wikiScope: resolveScope(req.user!.id),
      });
      res.status(201).json({ source });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.delete("/:id/sources/:sourceId", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      removeNotebookSource(
        db,
        paramId(req.params.id),
        paramId(req.params.sourceId),
        { tenantId, userId: req.user!.id }
      );
      res.status(204).end();
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/:id/notes", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      res.json({
        notes: listNotebookNotes(db, paramId(req.params.id), {
          tenantId,
          userId: req.user!.id,
        }),
      });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/:id/notes", (req, res) => {
    try {
      const tenantId = requireTenantId(req);
      const db = getTenantDb(tenantId);
      const note = createNotebookNote(db, paramId(req.params.id), {
        tenantId,
        userId: req.user!.id,
        title: typeof req.body?.title === "string" ? req.body.title : undefined,
        bodyMarkdown:
          typeof req.body?.bodyMarkdown === "string"
            ? req.body.bodyMarkdown
            : undefined,
      });
      res.status(201).json({ note });
    } catch (err) {
      if (err instanceof NotebookError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  return router;
}

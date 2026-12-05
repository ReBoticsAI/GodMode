/**
 * REST API for Computer Use sessions. Mounted at `/computer` under `/api/ai`.
 */
import { Router, type Request, type Response } from "express";
import {
  computerStageAllowed,
  computerStageDeniedMessage,
} from "../services/computer/computer-access.js";
import {
  ComputerSessionError,
  closeComputerSession,
  computerClick,
  computerKey,
  computerScreenshot,
  computerScroll,
  computerType,
  createComputerSession,
  getComputerSession,
  listComputerSessions,
  probeDocker,
  setComputerSessionMode,
  type ComputerSessionMode,
} from "../services/computer/computer-session.js";

function denyIfBlocked(res: Response): boolean {
  if (!computerStageAllowed()) {
    res.status(403).json({
      error: computerStageDeniedMessage(),
      computerDisabled: true,
    });
    return true;
  }
  return false;
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof ComputerSessionError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  res.status(500).json({ error: msg });
}

function agentIdFrom(req: Request): string {
  const body = req.body as { agentId?: string } | undefined;
  return String(req.query.agentId ?? body?.agentId ?? "intelligence");
}

function tenantIdFrom(req: Request): string {
  return String(req.tenantId ?? "").trim();
}

export function createComputerStageRouter(): Router {
  const router = Router();

  router.get("/status", async (_req, res) => {
    if (!computerStageAllowed()) {
      res.json({
        allowed: false,
        message: computerStageDeniedMessage(),
      });
      return;
    }
    const docker = await probeDocker();
    res.json({
      allowed: docker.ok,
      message: docker.ok ? null : docker.detail,
    });
  });

  router.get("/sessions", (req, res) => {
    if (denyIfBlocked(res)) return;
    const tenantId = tenantIdFrom(req);
    const agentId = String(req.query.agentId ?? "").trim() || undefined;
    res.json({
      sessions: listComputerSessions({
        tenantId: tenantId || undefined,
        agentId,
      }),
    });
  });

  router.post("/sessions", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const body = (req.body ?? {}) as { title?: string; agentId?: string };
      const session = await createComputerSession({
        agentId: agentIdFrom(req),
        tenantId: tenantIdFrom(req) || "default",
        title: body.title,
      });
      res.status(201).json({
        session,
        openComputerStage: true,
        sessionId: session.id,
        id: session.id,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/mode", (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const mode = String((req.body as { mode?: string })?.mode ?? "").trim() as ComputerSessionMode;
      if (mode !== "agent" && mode !== "paused" && mode !== "human") {
        res.status(400).json({ error: "mode must be agent, paused, or human" });
        return;
      }
      const session = setComputerSessionMode(req.params.id, mode);
      res.json({ session });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/screenshot", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const shot = await computerScreenshot(req.params.id);
      res.json(shot);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/click", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const body = req.body as {
        x?: number;
        y?: number;
        button?: "left" | "right" | "middle";
      };
      await computerClick(
        req.params.id,
        Number(body.x),
        Number(body.y),
        body.button
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/type", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const text = String((req.body as { text?: string })?.text ?? "");
      await computerType(req.params.id, text);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/key", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const key = String((req.body as { key?: string })?.key ?? "");
      await computerKey(req.params.id, key);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post("/sessions/:id/scroll", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      const body = req.body as { direction?: "up" | "down"; amount?: number };
      await computerScroll(
        req.params.id,
        body.direction === "up" ? "up" : "down",
        body.amount
      );
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get("/sessions/:id", (req, res) => {
    if (denyIfBlocked(res)) return;
    const session = getComputerSession(req.params.id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json({ session });
  });

  router.delete("/sessions/:id", async (req, res) => {
    if (denyIfBlocked(res)) return;
    try {
      await closeComputerSession(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}

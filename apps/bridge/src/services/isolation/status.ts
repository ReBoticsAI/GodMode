/**
 * Platform-admin snapshot for Cloud isolation (#780 / #781).
 */
import { config } from "../../config.js";
import { listOpenJobThrowaways } from "./job-throwaway.js";
import { listUserBoxes } from "./user-box-registry.js";
import type { IsolationStatusSnapshot } from "./types.js";

export function getIsolationStatus(): IsolationStatusSnapshot {
  const boxes = listUserBoxes();
  const openJobs = listOpenJobThrowaways();
  const notes: string[] = [];

  if (config.userBoxMode === "off") {
    notes.push(
      "USER_BOX_MODE=off: Cloud still uses the shared Bridge process (no per-user box)."
    );
  } else {
    notes.push(
      "USER_BOX_MODE=registry: in-process per-user box registry (prototype; not fleet default)."
    );
  }

  if (config.jobThrowawayMode === "off") {
    notes.push(
      "JOB_THROWAWAY_MODE=off: untrusted bursts stay on shared Bridge Layers 1–4."
    );
  } else if (config.jobThrowawayMode === "stub") {
    notes.push(
      "JOB_THROWAWAY_MODE=stub: lifecycle only (no Docker). Use supervisor on hub/SaaS Linux."
    );
  } else {
    notes.push(
      "JOB_THROWAWAY_MODE=supervisor: disposable strong containers via host build supervisor /v1/job."
    );
  }

  notes.push(
    "Not bank-grade or dedicated tenancy. Dedicated VPS remains Phase 5 (#782)."
  );

  return {
    userBoxMode: config.userBoxMode,
    jobThrowawayMode: config.jobThrowawayMode,
    boxCount: boxes.filter((b) => b.status !== "stopped").length,
    openJobCount: openJobs.length,
    boxes,
    openJobs,
    notes,
  };
}

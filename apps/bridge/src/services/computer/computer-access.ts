/**
 * Computer Use (agent desktop sandbox) gate.
 * Local + Docker: on. SaaS: off until disposable jobs (#780).
 */
import { config } from "../../config.js";

export function resolveComputerStageAllowed(opts: {
  isSaas: boolean;
  envAllow?: string | undefined;
}): boolean {
  const raw = (opts.envAllow ?? "").trim();
  if (raw === "1" || raw.toLowerCase() === "true") return true;
  if (raw === "0" || raw.toLowerCase() === "false") return false;
  if (opts.isSaas) return false;
  return true;
}

export function computerStageAllowed(): boolean {
  return resolveComputerStageAllowed({
    isSaas: config.isSaas,
    envAllow: process.env.PLATFORM_ALLOW_COMPUTER_STAGE,
  });
}

export function computerStageDeniedMessage(): string {
  return (
    "Computer Use is disabled on this installation. " +
    "Use GodMode Local with Docker Desktop for the agent desktop sandbox. " +
    "Cloud Computer sessions wait on disposable jobs (#780)."
  );
}

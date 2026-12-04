import type { EventEmitter } from "node:events";
import type { LlmManager } from "./llm-manager.js";

type RsiRuntime = {
  llm: LlmManager;
  bus?: EventEmitter;
};

let runtime: RsiRuntime | null = null;

export function setRsiRuntime(next: RsiRuntime): void {
  runtime = next;
}

export function getRsiRuntime(): RsiRuntime | null {
  return runtime;
}

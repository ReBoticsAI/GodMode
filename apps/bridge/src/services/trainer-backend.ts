/**
 * Pluggable TrainerBackend contract for host AiTrainingManager.
 *
 * Plugins register backends (peft_qlora, unsloth_qlora, scratch_budget, …).
 * Public OSS core never statically imports Unsloth or @godmode-plugin-*.
 */

export type TrainerBackendKind =
  | "peft_qlora"
  | "unsloth_qlora"
  | "external_script"
  | "scratch_budget"
  | "cpt"
  | string;

export interface TrainerBackendInfo {
  id: string;
  kind: TrainerBackendKind;
  label: string;
  description?: string;
  /** When false, studio may show the backend but enqueue will fail with a clear error. */
  available: boolean;
  /** Optional wall-clock budget support (Autoresearch). */
  supportsBudget?: boolean;
  pluginId?: string;
}

export interface TrainerJobSpec {
  adapterId: string;
  adapterDbId: string;
  outputDir: string;
  baseModel: string;
  llamaCppDir?: string;
  datasetPath: string;
  epochs: number;
  learningRate: number;
  loraRank: number;
  domain?: string;
  description?: string;
  adapterName: string;
  backendId?: string;
  /** Autoresearch wall-clock cap in seconds. */
  budgetSeconds?: number;
  /** Absolute path to the JSON job-spec file written by AiTrainingManager. */
  specFile: string;
  [key: string]: unknown;
}

export interface TrainerSpawnRequest {
  jobId: string;
  spec: TrainerJobSpec;
  pythonBin: string;
  repoRoot: string;
}

export interface TrainerSpawnResult {
  /** argv for child_process.spawn (executable + args). */
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * A registered trainer implementation. Host spawns the process; backends only
 * decide how to invoke training (script path, args, env).
 */
export interface TrainerBackend {
  info: TrainerBackendInfo;
  /**
   * Resolve spawn argv for a job. Throw a clear Error when the backend cannot
   * run (missing pip env, missing script, etc.).
   */
  resolveSpawn(req: TrainerSpawnRequest): TrainerSpawnResult;
}

const backends = new Map<string, TrainerBackend>();

export function registerTrainerBackend(backend: TrainerBackend): void {
  const id = backend.info.id.trim();
  if (!id) throw new Error("TrainerBackend id required");
  backends.set(id, backend);
}

export function unregisterTrainerBackend(id: string): boolean {
  return backends.delete(id);
}

export function getTrainerBackend(id: string): TrainerBackend | null {
  return backends.get(id) ?? null;
}

export function listTrainerBackends(): TrainerBackendInfo[] {
  return [...backends.values()].map((b) => ({ ...b.info }));
}

export function clearTrainerBackends(): void {
  backends.clear();
}

/** Built-in OSS-friendly stub: documents PEFT/TRL path without requiring Unsloth. */
export function createPeftQloraStubBackend(): TrainerBackend {
  return {
    info: {
      id: "peft_qlora",
      kind: "peft_qlora",
      label: "PEFT / TRL QLoRA",
      description:
        "OSS-friendly QLoRA path. Requires a Local PEFT/TRL trainer script; not bundled as Unsloth.",
      available: false,
      supportsBudget: false,
    },
    resolveSpawn() {
      throw new Error(
        "peft_qlora backend is not configured on this host. Install a Local PEFT/TRL trainer or select another backend."
      );
    },
  };
}

/** Built-in external-script backend that shells an optional Local Unsloth script. */
export function createExternalScriptBackend(opts: {
  id?: string;
  kind?: TrainerBackendKind;
  label: string;
  description?: string;
  scriptPath: string;
  available?: boolean;
}): TrainerBackend {
  const id = opts.id ?? "external_script";
  const scriptPath = opts.scriptPath;
  const available =
    opts.available ??
    (() => {
      try {
        // Lazy require avoided; caller may pass available after fs.existsSync.
        return true;
      } catch {
        return false;
      }
    })();

  return {
    info: {
      id,
      kind: opts.kind ?? "external_script",
      label: opts.label,
      description: opts.description,
      available,
      supportsBudget: false,
    },
    resolveSpawn(req) {
      if (!available) {
        throw new Error(`Trainer backend "${id}" is not available on this host`);
      }
      return {
        command: req.pythonBin,
        args: [scriptPath, req.spec.specFile],
        cwd: req.repoRoot,
      };
    },
  };
}

/** Autoresearch scratch/CPT stub until plugin registers a real backend. */
export function createScratchBudgetStubBackend(): TrainerBackend {
  return {
    info: {
      id: "scratch_budget",
      kind: "scratch_budget",
      label: "Scratch / budget train",
      description:
        "Autoresearch novel-model loop with a fixed wall-clock budget. Register a real backend from the Train plugin.",
      available: false,
      supportsBudget: true,
    },
    resolveSpawn() {
      throw new Error(
        "scratch_budget backend is not configured. Install/enable the Train studio plugin backend."
      );
    },
  };
}

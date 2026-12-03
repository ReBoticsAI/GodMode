import fs from "node:fs";
import path from "node:path";
import type { GodModePluginRegister } from "@godmode/plugin-api";

const PLUGIN_ID = "godmode-plugin-train";
const DEPT_ID = "train";
const STUDIO_KIND = "train-studio";
const STUDIO_NODE_ID = "train-studio";

function scriptPath(pluginRoot: string, name: string): string {
  return path.join(pluginRoot, "scripts", name);
}

export const register: GodModePluginRegister = (api) => {
  const pluginRoot = api.pluginRoot;

  // Directory structure: Train → Studio (page kind rendered by web bundle).
  api.hooks.on("tenant:install", async ({ tenantId, host }) => {
    const tenantDb = host.getTenantDb(tenantId) as {
      prepare: (sql: string) => { run: (...args: unknown[]) => unknown };
    };
    tenantDb
      .prepare(
        `INSERT OR IGNORE INTO structure_nodes
           (id, parent_id, label, icon, segment, kind, object_type, right_sidebar, agent_id, plugin_id, built_in, sort_order, tabs_json)
         VALUES (?, NULL, ?, 'sparkles', ?, 'placeholder', NULL, NULL, NULL, ?, 0, 55, NULL)`
      )
      .run(DEPT_ID, "Train", DEPT_ID, PLUGIN_ID);
    tenantDb
      .prepare(
        `INSERT OR IGNORE INTO structure_nodes
           (id, parent_id, label, icon, segment, kind, object_type, right_sidebar, agent_id, plugin_id, built_in, sort_order, tabs_json)
         VALUES (?, ?, ?, 'cpu', ?, ?, NULL, NULL, NULL, ?, 0, 0, NULL)`
      )
      .run(
        STUDIO_NODE_ID,
        DEPT_ID,
        "Studio",
        STUDIO_NODE_ID,
        STUDIO_KIND,
        PLUGIN_ID
      );
  });

  api.pageKinds.register([STUDIO_KIND]);

  // Phase-1 backends: dry-run scripts so Local dogfood can enqueue without Unsloth/GPU.
  // Real PEFT/Unsloth Local backends can replace these later behind the same ids.
  const loraDry = scriptPath(pluginRoot, "lora-dryrun.py");
  const scratchDry = scriptPath(pluginRoot, "scratch-budget-dryrun.py");
  if (api.host.registerTrainerBackend && fs.existsSync(loraDry)) {
    api.host.registerTrainerBackend({
      info: {
        id: "peft_qlora",
        kind: "peft_qlora",
        label: "PEFT / TRL QLoRA (dry-run scaffold)",
        description:
          "Phase-1 studio dry-run. Replace with a real PEFT/TRL trainer on Local GPU later.",
        available: true,
        supportsBudget: false,
        pluginId: PLUGIN_ID,
      },
      resolveSpawn(req) {
        return {
          command: req.pythonBin,
          args: [loraDry, String(req.spec.specFile ?? "")],
          cwd: pluginRoot,
        };
      },
    });
  }
  if (api.host.registerTrainerBackend && fs.existsSync(scratchDry)) {
    api.host.registerTrainerBackend({
      info: {
        id: "scratch_budget",
        kind: "scratch_budget",
        label: "Scratch budget (Autoresearch dry-run)",
        description:
          "Autoresearch wall-clock dry-run that writes metrics.json. Real novel-model trainers come later.",
        available: true,
        supportsBudget: true,
        pluginId: PLUGIN_ID,
      },
      resolveSpawn(req) {
        return {
          command: req.pythonBin,
          args: [scratchDry, String(req.spec.specFile ?? "")],
          cwd: pluginRoot,
        };
      },
    });
  }

  async function bridgeJson(
    hostPath: string,
    init?: RequestInit
  ): Promise<unknown> {
    const res = await api.host.bridgeFetch(hostPath, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { raw: text };
    }
    if (!res.ok) {
      const err =
        body && typeof body === "object" && "error" in body
          ? String((body as { error: unknown }).error)
          : `HTTP ${res.status}`;
      throw new Error(err);
    }
    return body;
  }

  api.tools.register([
    {
      name: "list_training_jobs",
      description: "List host AiTrainingManager jobs (Train studio).",
      mode: "auto",
      departments: [DEPT_ID],
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 200 },
        },
      },
      async handler() {
        return bridgeJson("/api/ai/training/jobs");
      },
    },
    {
      name: "enqueue_training_job",
      description:
        "Enqueue a LoRA/QLoRA or Autoresearch training job through the host TrainingJob action.",
      mode: "confirm",
      departments: [DEPT_ID],
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["adapter_name", "dataset_id"],
        properties: {
          adapter_name: { type: "string", minLength: 1 },
          dataset_id: { type: "string", minLength: 1 },
          backend_id: { type: "string" },
          base_model: { type: "string" },
          epochs: { type: "integer", minimum: 1 },
          learning_rate: { type: "number" },
          lora_rank: { type: "integer", minimum: 1 },
          budget_seconds: { type: "integer", minimum: 30 },
          description: { type: "string" },
          domain: { type: "string" },
        },
      },
      async handler(args, ctx) {
        return api.kernel.runAction(
          "TrainingJob",
          "enqueue",
          {
            adapter_name: args.adapter_name,
            dataset_id: args.dataset_id,
            backend_id: args.backend_id,
            base_model: args.base_model,
            epochs: args.epochs,
            learning_rate: args.learning_rate,
            lora_rank: args.lora_rank,
            budget_seconds: args.budget_seconds,
            description: args.description,
            domain: args.domain,
          },
          {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            activeAgentId: ctx.activeAgentId,
            role: "intelligence",
            source: "agent",
          }
        );
      },
    },
    {
      name: "cancel_training_job",
      description: "Cancel the active host training job.",
      mode: "confirm",
      departments: [DEPT_ID],
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["job_id"],
        properties: {
          job_id: { type: "string", minLength: 1 },
        },
      },
      async handler(args, ctx) {
        return api.kernel.runAction(
          "TrainingJob",
          "cancel",
          {},
          {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            role: "intelligence",
            source: "agent",
          },
          String(args.job_id)
        );
      },
    },
    {
      name: "list_research_runs",
      description: "List Autoresearch ResearchRun rows from the host Workspace DB.",
      mode: "auto",
      departments: [DEPT_ID],
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      async handler() {
        return bridgeJson("/api/ai/research-runs");
      },
    },
  ]);
};

export default register;

# Agent capability path

One path from an agent's intent to every durable product action.

## One dispatch path

- `AI_TOOL_REGISTRY` advertises every tool the agent can see.
- `executeTool` dispatches generated kernel tools first (`create_record`, `update_record`, and per-ObjectType tools), then static tools for declared protocol exceptions.
- The kernel enforces tenant, role, confirmation, and audit before the adapter writes. Mutations append to `platform_action_log` and `events`.
- A new durable feature either declares an ObjectType and inherits the generated tools, or ships a static tool with a parity inventory entry. There is no third path.

## Surfaces

- `open_surface` opens any signed-in shell tab or Canvas kind. The allowlist lives in `apps/bridge/src/services/agent-surface-tools.ts`.
- `open_guide_surface` opens the visitor guide surfaces.
- `open_public_resource` opens marketing and public pages.
- Every shell tab and Canvas kind must appear in `AGENT_OPEN_SURFACE_TARGETS`. `npm run audit:agent-capability` fails when a surface or kernel action has no tool path.

## ObjectTypes

- Core definitions live in `apps/bridge/src/kernel/domains`.
- Each ObjectType gets generic CRUD and per-type tools from `apps/bridge/src/kernel/auto-tools.ts`.
- Plugin ObjectTypes registered with the domain SQLite helper inherit the same generated tools.

## Static tool packs

Static tools cover wire-level or host-bound capabilities that are not ObjectType CRUD:

- Browser and Computer stages: create, navigate, click, type, screenshot, pause, takeover, resume.
- Notebooks: binder create, update, delete, sources, notes, chat, citations.
- Bench: run a suite, record a score.
- Training: list backends, jobs, and datasets, start a job, cancel a job.
- Marketplace, Vault, Workflows, Tasks, Calendar, and notifications.

Every static write tool has an entry in `scripts/ai-tool-parity-inventory.json`. `npm run test:audit` fails when a write tool is missing from the inventory.

## Training ownership

Core owns the Training tool surface, the job ledger, the adapter records, and the refusal path. Trainer backends are host-local or plugin-registered.

- Host-local: the optional Unsloth script at `scripts/ai/unsloth-train.py`.
- Plugin: the Train studio plugin registers its backend through the trainer registry.
- Core does not install trainers, grant credentials, or spawn an unregistered command.

`start_training` requires a signed-in user and workspace, an adapter name, and a registered backend that is available on this host. When no backend is available, the agent calls `report_capability_gap`. RSI stores the gap in `ai_rsi_capability_gaps` and files an issue when the GitHub App is configured. The failure is visible, not silent.

## Passenger

Passenger uses the same chat turn and tool loop. Confirm-mode tools pause for approval, and Browser or Computer sessions can pause, hand to the person, and resume. Passenger does not get a second permission model or a parallel tool path.

## Proof and gates

- `apps/bridge/src/services/__tests__/agent-capability-proof.test.ts` runs the multi-surface acceptance scenario through `executeTool`.
- The proof covers notebooks, tasks, calendar, bench, the Training gap path, every `open_surface` target, the Browser and Computer handoff tools, and the kernel audit trail.
- Gates: `npm run audit:agent-capability`, `npm run audit:kernel:strict`, `npm run test:audit`, and `npm run test:gate`.

## Non-goals

- Bypassing roles or kernel confirmations.
- Auto-installing trainers or untrusted plugins.
- A second dispatch path for a new feature.

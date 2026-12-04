# AGENTS.md

## Setup and verification

- Node 22.13+ and npm 10+. npm workspaces are `apps/*` and `packages/*`; `plugins/*`, `sites/*`, and `scripts/*` are not workspaces.
- Root `.npmrc` sets `ignore-scripts=true` for Cloudflare Pages. After a plain install, run `npm run rebuild:natives` from the repo root; `npm run dev` and `npm run dev:bridge` also ensure addons. Do not `npm install` or `npm rebuild` inside `apps/bridge`. Full-scripts alternative: `NPM_CONFIG_IGNORE_SCRIPTS=false npm ci`.
- Copy `apps/bridge/.env.example` to `apps/bridge/.env` before dev. Web is on 5173, Bridge on 3847. `AUTH_ALLOW_ANONYMOUS=true` is for headless local tooling only; keep it false on any exposed host. With `INITIAL_ADMINS` empty, the first signup becomes platform admin.
- `npm run build:packages` builds the library workspaces into `dist`. Run it before Bridge/Web builds or workspace typechecks; root `npm run typecheck` already does it. CI runs it before `test:release`, audits, `npm test`, and typecheck.
- `npm run test:gate` is the local pre-PR gate for kernel or route changes: packages, typecheck, strict kernel audit, agent capability audit, OSS/data-plane audits, audit tests, release tests, then Vitest. CI additionally runs `audit:cursor-attribution` before install, installs bubblewrap on Linux, validates deploy compose files, builds `deploy/Dockerfile`, and smoke-tests `/api/health` (`.github/workflows/release-validation.yml`).
- Single test: `npm test -- path/to/file.test.ts` (or `npx vitest run path/to/file.test.ts`). Focused checks: `npm run test:objecttypes`, `npm run test:audit`, `npm run test:release`, `npm run audit:kernel:strict`, `npm run audit:agent-capability`.
- `vitest.config.ts` uses an explicit `include` list: new test files outside it will not run until added there. It sets `fileParallelism: false` (suites share the singleton SQLite schema), `globals: false`, and maps `@` to `apps/web/src`.
- `npm run audit:kernel:parity` regenerates gitignored `artifacts/kernel-parity-report.{json,md}`. Committed snapshots and `OPEN_DEBT.json` under `scripts/parity-report/` gate new findings and stale debt IDs. Do not recreate `docs/KERNEL_MIGRATION_MATRIX.md` (OSS ban).
- Desktop packaging needs Bridge and Web built first, then `RELEASE_VERSION=vX RELEASE_COMMIT=<sha> npm run package:desktop`; installers land in `release-out/`.

## Architecture and boundaries

- Durable domain mutations cross the ObjectType kernel. Definitions live in `apps/bridge/src/kernel/domains`; declare operations and actions explicitly and keep declaration, adapter, and handler parity. Preserve `OperationContext` tenant, role, confirmation, and installed-plugin checks.
- UI and agents must consume the same kernel capability: web forms call the same action schema, agents use generated ObjectType tools or thin delegating wrappers. New static `write: true` AI tools require an entry in `scripts/ai-tool-parity-inventory.json`; prefer a declared action instead.
- Protocol exceptions are wire-level only (cookies, streams or binary, ephemeral presence, read-only analytical POST, signed command or payment transport). Durable effects still kernel-dispatch; see `docs/OBJECTTYPE_KERNEL.md`.
- Domain-specific integrations belong in external plugin repos, not OSS core. `plugins/` holds local examples. Core changes must not add private `@godmode-plugin-*` dependencies or operator PII (`npm run audit:oss`, `scripts/oss-debt.json`).
- `sites/www` is not a separate app: marketing embeds in the chat-first shell (`/?resource=site:…`; `/www/*` redirects). Cloudflare Pages may serve marketing at `/`.
- Primary UX is the chat-first shell ([docs/CHAT_FIRST_SHELL.md](docs/CHAT_FIRST_SHELL.md)). Graph projection (`GET /api/graph/projection`) is an architecture/map API, not primary nav. Follow `.cursor/rules/graph-isolation-assumptions.mdc`: Hub not Heart, You versus `User` in objectType/API, and do not conflate map, SQLite universe, and isolation ladder.
- Public naming: [docs/NAMING.md](docs/NAMING.md) (Command Center, Inference Router, Systems‑1 Prompt Router, RSI, Metadata Kernel). Architecture hub: [docs/architecture/index.md](docs/architecture/index.md).
- Work protocol: [docs/ROADMAP.md](docs/ROADMAP.md). Claim with assignee, the `wip` label, and a branch comment; keep one active epic; Ready issues are fully specified; PRs close the issue. Ship Core via the GodMode Roadmap Project Ready → Done loop.
- Flow-core pattern: `GraphDoc -> compileGraphToSpec() -> Spec -> apply()`. Structure layout is a sidecar (`structure.graph_json` in `ai_settings`); tree edits write `structure_nodes`.

## Conventions that gates enforce

- Commit messages and PR/chat text must not carry Cursor or agent attribution such as `Co-authored-by: Cursor <cursoragent@cursor.com>`. `npm run audit:cursor-attribution` fails CI.
- Human-facing prose, docs, and UI copy avoid em dashes and `--` as an em-dash substitute; use periods, commas, colons, or parentheses. Do not write agent meta voice or tooling footers.
- Web UI uses shadcn/ui in `apps/web`: `@/components/ui/*`, semantic Tailwind tokens, `cn()`, and lucide icons. Add components with `npx shadcn@latest` using `-c apps/web` from the repo root; no parallel design systems.
- Fix production schema or contract gaps instead of swallowing missing-table errors in tests. Align fixtures with real migrations.
- PRs go to `main` after launch. Until the v2.0.0 launch merge, feature PRs target `feat/chat-first-shell` (the launch branch) and keep it as the working tip. When launch is ready, merge `feat/chat-first-shell` to `main` in one launch PR, then return feature PRs to `main`. Reference issue numbers. Docs-only clarification PRs can skip the full kernel gate but should state that CI impact is none.

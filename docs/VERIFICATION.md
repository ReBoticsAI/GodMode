# Verification walkthrough

Use this checklist after `npm run dev` to confirm your GodMode install is working.

**Demo account:** set via seed script (`DEMO_EMAIL` / `DEMO_PASSWORD` — password required)

**Seed demo data (optional):**

```bash
DEMO_PASSWORD=your-secret node scripts/seed-readme-demo.mjs
```

---

## 1. Server health

```powershell
Invoke-RestMethod http://127.0.0.1:3847/api/health
```

Expect: `{ ok: true, deploymentMode: "local", hub: false }`

---

## 2. Official marketplace catalog

1. Sign in at http://127.0.0.1:5173
2. Open **Directory → Platform → Marketplace** (or **Plugins** for installed packs; legacy `/marketplace` redirects)
3. **Official** tab should list curated entries from [GodMode-Marketplace](https://github.com/ReBoticsAI/GodMode-Marketplace) (and Cloud Official rows on SaaS), including:
   - Research Agent Pack
   - Work Starter Department
   - Productivity Skills
   - Git (`godmode-plugin-git`) when present in the feed
   - GitHub (`godmode-plugin-github`) when present in the feed
4. Click **Install** on any free pack
5. Open **Installed** tab to confirm
6. On Cloud, an empty Official tab must not suggest `MARKETPLACE_LOCAL_CATALOG_PATH` (that hint is self-host/dev only)

![Marketplace Official tab](assets/readme/marketplace.png)

### Official connector smoke (GitHub reference, #434)

1. Vault / AI Settings → **Connect GitHub** (App configured via `GITHUB_APP_*`)
2. Confirm status shows connected; disconnect clears tokens
3. With Connect linked, coding host tools (`git_clone` / `github_pr_create`) work under confirmation
4. Optional: Marketplace → Official → install pinned `godmode-plugin-github`; uninstall revokes capability grants
5. Quality bar: [OFFICIAL_CONNECTORS.md](./OFFICIAL_CONNECTORS.md)

---

## 3. First-run onboarding

On a fresh **workspace** (or reset tenant onboarding settings), the **FirstRunWizard** appears after auth gates clear (SaaS: email verified):

1. Welcome step
2. LLM setup: local GGUF / Ollama / Vault on self-host; Vault BYOK only on Cloud (`INSTALLATION_SURFACE=saas`)
3. **Get started** opens the workspace

Each user/workspace completes this independently on multi-tenant hubs.

See [ONBOARDING.md](./ONBOARDING.md).

---

## 3b. Chat-first shell smoke

After sign-in, confirm the Command Center shell (not graph-first navigation). See [CHAT_FIRST_SHELL.md](./CHAT_FIRST_SHELL.md).

1. **Directory** (left rail or sheet): **Platform → Intelligence** opens; personal plane rows (Dashboard, Digital You, Tasks, Calendar, Vault) load; **Wiki**, **Settings**, **Plugins**, and **Chat** rows respond.
2. **Chat** stays the primary pane while you navigate; send a short message to Intelligence and confirm streaming.
3. **Drawer** (right): open **Page**, **Context**, and **Canvas** tabs without stacking a second sidebar; Tasks or Calendar from Directory should open in the drawer or linked surface without console errors.
4. Toggle **Directory** off and on; resize or switch portrait/landscape if practical and confirm the split still shows chat + one drawer.

---

## 4. Shared + Tailscale network

1. Open **Shared** (`/settings/shared`)
2. **Network (Tailscale)** panel shows status and federation URL when Tailscale is running
3. **Enable Tailscale URL** sets `FEDERATION_PUBLIC_URL` for cross-home sharing
4. **Invite** sends a Tailscale email invite and records a pending peer
5. **Accept federated share invite** accepts a token from another Bridge

![Shared network panel](assets/readme/shared.png)

See [SHARED_FEDERATION.md](./SHARED_FEDERATION.md).

---

## 5. Support routing

The Support page and chat tab are retired. Use the `#support` Cloud Chat channel or open the Support agent and ask it to file the report. The agent gathers context first, then offers a Core issue (via the platform GitHub App when available) or a shared-resource handoff to the owner.

On hubs, Admin can still staff a **Support group** (users and/or agents) who answer inbound tickets.

---

## 6. Admin (local install)

1. Sign in as platform admin (first signup or `INITIAL_ADMINS`)
2. **Admin** should show **Workspace template**, **Users**, **Support** only
3. **Billing** tab appears only when `DEPLOYMENT_MODE=hub`

---

## 7. Verify Intelligence

1. Open **Chat** and select **Intelligence**
2. Pick a model from the composer catalog (local GGUF, Cursor, or provider) — or connect Cursor under **Vault → Cursor subscription**
3. Confirm **EmbeddingGemma** (and other embed-only GGUFs) do **not** appear as chat models
4. Send a message — confirm the agent responds
5. Try chat modes from the composer:
   - **Agent** — full tool access (default)
   - **Plan** — structured planning without auto-execution
   - **Ask** — read-only Q&A
6. Optional: ask Intelligence to create a wiki page or task card to confirm platform tools work

### Optional: Cursor subscription

1. **Vault → Cursor subscription** → paste User API key → **Connect**
2. Badge shows **Connected**; Intelligence picker lists **Auto (Cursor picks)** and named models
3. Chat with tools (e.g. remember / list skills) under `cursor_cloud`

See [CURSOR_SUBSCRIPTION.md](./CURSOR_SUBSCRIPTION.md).

### Optional: embeddings / memory

When `EMBEDDINGS_ENABLED=true` (and optionally `EMBEDDINGS_EXTERNAL`):

1. Embedder health responds on the configured host/port (default `:8082`)
2. Saving a memory indexes for hybrid RAG; chat can inject a memory section

See [AGENT_MEMORY.md](./AGENT_MEMORY.md) and [CONFIGURATION.md](./CONFIGURATION.md).

### Core agent git cycle

1. Open `/coding` → **Git** and confirm branch / dirty summary loads (or a clear not-a-repo error)
2. Ask Intelligence to `git_status` on the coding root
3. Small edit → `git_branch` (throwaway) → `git_diff` → `git_add` → `git_commit` (confirm shows diff) → `git_push` if an HTTPS remote already exists (confirm; deny force-push)
4. Deny a push confirm once and confirm the push does not run
5. Optional: with Vault GitHub Connect linked, `github_pr_create` opens a host review request (Attention shows the PR link or failure)

See [coding-stage](./features/coding-stage.md) and [git-github-plugins](./features/git-github-plugins.md).

---

## 8. ObjectType kernel regression checks

Run the automated gate before deployment:

```bash
npm run audit:kernel:strict
npm run audit:kernel:parity
npm run audit:oss
npm run test:audit
npm run test:release
npm run typecheck
npm test
npm run build --workspace @godmode/bridge
npm run build --workspace @godmode/web
```

`npm run audit:kernel:parity` regenerates `artifacts/kernel-parity-report.{json,md}`
(gitignored) — the product-parity gap matrix for agent vs user ownership,
read/write split-brain, and HTTP `OperationContext.agentId` wiring. Committed
snapshots live under `scripts/parity-report/`. Known P0 debt is listed in
`scripts/parity-report/OPEN_DEBT.json`; strict CI fails on **new** blocking
findings or stale debt IDs (fail-closed against regression). Clear OPEN_DEBT
entries only after the corresponding fix lands. Do not recreate the deleted
`docs/KERNEL_MIGRATION_MATRIX.md` (OSS ban).

Default product recommendation from the re-audit: **restore dual model**
(personal **Directory → Tasks** / **Directory → Calendar** plus per-agent chat workspaces), not collapse. Legacy `/tasks` and `/calendar` redirects remain for deep links.
`npm run test:gate` runs the package build, typecheck, kernel audit, and test
suite together. At the completion baseline, strict audit output must report:

- 15 mutation routes: 3 kernel Record, 2 kernel action, 5 kernel-delegated,
  5 protocol exceptions;
- 0 legacy routes, 0 legacy callers, 0 unmatched mutation callers;
- 0 direct SQL/filesystem writes in audited entry points;
- 75 ObjectTypes, 75 static tools, 346 generated tool candidates, and
  0 static/generated collisions.

Then validate the production deployment manually:

1. Build the production Docker image and confirm `/api/health` returns `ok`.
2. Sign in and inspect `/api/object-types` and `/api/kernel/capabilities`; the
   deployed registry should expose the 75 audited core ObjectTypes including
   `StructureNode`, plus the ObjectTypes from plugins installed for that tenant.
3. Create, update, read, list, and delete a disposable Record through a supported
   ObjectType. Confirm unsupported operations are rejected.
4. Execute a lifecycle action and verify invalid input, missing role, and missing
   confirmation are rejected.
5. Start asynchronous actions and inspect their `OperationRun` rows. Verify
   timeout, retry/backoff, max-attempt exhaustion, declared cancellation,
   idempotent replay, and restart/expired-lease recovery. Confirm replay-unsafe
   interrupted work fails with `KERNEL_REPLAY_UNSAFE`.
6. Install a plugin with ObjectTypes, confirm its navigation and Records appear
   only for that tenant, uninstall it, and confirm the runtime visibility is
   removed while native data remains available for reinstall/recovery.
7. Exercise Structure navigation, generic Record list/form pages, and a declared
   action from the web UI.
8. Confirm live chat still streams tokens; streaming is a protocol exception,
   not a normal Record action response.
9. Upload and download a DM attachment and confirm authorized binary transfer
   still works. Do not describe multipart or byte-stream transport as Record
   CRUD.
10. Trigger a declared durable event, fail one named consumer, then retry.
    Confirm completed consumer receipts are skipped and the unfinished consumer
    resumes.
11. With two tenants, verify a shared-resource viewer can read but cannot
    mutate, an editor writes the owner's database, and revoked, expired,
    wrong-kind, clone, and guessed-ID access fails closed.
12. Interrupt a marketplace clone acquisition between core and tenant steps,
    repeat it with the same idempotency key, and confirm the saga resumes to one
    import and one purchase.

### Z440 revision and image identity

Run this on the Z440 before the manual browser pass. Do not infer the deployed
revision from a mutable image tag or container creation time.

```powershell
$ExpectedRevision = "<release-manifest-full-sha>"
$ExpectedImage = "ghcr.io/reboticsai/godmode@sha256:<release-manifest-digest>"
$env:GODMODE_IMAGE = $ExpectedImage
docker pull $ExpectedImage
docker compose -f deploy/docker-compose.prod.yml up -d --force-recreate godmode
$Container = (docker compose -f deploy/docker-compose.prod.yml ps -q godmode).Trim()
$RunningImage = (docker inspect --format '{{.Image}}' $Container).Trim()
$ExpectedImageId = (docker image inspect $ExpectedImage --format '{{.Id}}').Trim()
if ($RunningImage -ne $ExpectedImageId) {
  throw "Running container image does not match the signed release digest"
}

Write-Output "release revision=$ExpectedRevision"
docker image inspect $ExpectedImage --format 'image={{.Id}} created={{.Created}}'
docker inspect --format 'container={{.Id}} image={{.Image}} started={{.State.StartedAt}}' $Container
Invoke-RestMethod http://127.0.0.1/api/health
```

Record the full 40-character revision, immutable image ID, and running
container image ID with the test evidence.

### Browser regression checklist

The Z440 browser pass is manual; Playwright is not part of CI. Mark each item
only after a human or browser agent verifies the running image:

- sign up/sign in, account-menu workspace switch, and first-run wizard;
- left Directory rows (User, Digital subtree, Platform with Wiki, Plugins,
  People, Agents, Chat) and drawer surfaces (Tasks, Calendar,
  Vault, Bank, Shared, Records, Settings) load without console or
  network errors;
- the header bell opens Notifications in the drawer, counts unread hub rows and
  toast-backed rows once, and a new toast appears in the list;
- the `#support` channel and Support agent still route reports without a
  standalone Support page or chat Profile tab;
- Intelligence chat streams tokens and executes a generated Record/action tool;
- generic Record list/form create, edit, action, and delete flows;
- viewer/editor shared-resource behavior across two tenants;
- plugin install, navigation, Record/action use, uninstall, and reinstall;
- DM text, typing presence, attachment upload, and binary download;
- page refresh and Bridge restart preserve completed durable state and recover
  eligible async work.
- Admin → Updates shows the installed version, deployment surface, selected
  stable/nightly channel, and last-check state only to platform admins;
- a signed newer manifest creates exactly one update notification, while
  repeated ETag/304 checks do not duplicate it;
- defer, skip, check, download, and supported apply actions use kernel
  confirmations/idempotency and survive a Bridge restart;
- Docker and bare-metal update rehearsals create and verify a complete snapshot,
  report deep readiness, and either commit the expected release identity or
  restore the prior runtime/data snapshot after a forced failure;
- an offline signed release bundle imports successfully, while a changed hash,
  invalid signature, incompatible schema, incompatible plugin, or insufficient
  disk-space preflight fails closed.

This checklist is pending until the parent task records browser confirmation; an
updated document or passing automated tests alone do not establish completion.

See [OBJECTTYPE_KERNEL.md](./OBJECTTYPE_KERNEL.md).

---

## Intelligence write-tool confirm preview (#71)

With tool autonomy off (or writes requiring confirm):

1. Ask Intelligence to edit a small file via `edit_file` / `write_file` / `apply_patch`.
2. Confirm card should show a **Preview diff** (unified) before Approve.
3. Deny leaves the file unchanged; Approve applies and still shows the post-apply diff in the tool result.
4. For `.ts` / `.tsx` writes, the tool result should also show a **Diagnostics** block (or skip when no tsconfig).

## Local backend workspace knowledge (#71 / #135)

With a local (non-`cursor_cloud`) Intelligence agent and a coding root that contains `AGENTS.md` and/or `.cursor/rules/*.mdc`:

1. Open **Directory → agent drawer → Context → Rules** or **Skills** (or `/api/ai/inspect`).
2. Imported workspace rows appear with a **Workspace** source badge (ids like `cursor-ws-agents-md`).
3. Create or edit a native rule in **Context → Rules**; re-import / chat sync must **not** overwrite that edit (`user_edited`).
4. Use **Import from coding root** for an explicit force refresh of unchanged imports.
5. Switching the agent to `cursor_cloud` should not re-import those rows for double injection (SDK `settingSources` covers project instructions). Prefer editing Rules in the agent drawer for local backends.

## MCP settings (#71 / #135 / #449 / #555 / #587 / Cloud dogfood)

Callable MCP is a GodMode platform feature (Bridge MCP host), not Cursor-only. Primary config is the workspace tenant setting (`ai_settings` key `mcp.servers`), edited on Agents → Pipeline → MCP. Coding-root `.godmode/mcp.json` / `.cursor/mcp.json` can be imported once.

With workspace MCP servers, or a coding root file when the workspace setting is absent:

1. Open Agents → Pipeline → **MCP** node (or `GET /api/ai/mcp`).
2. Server names and transports list; secrets in `env` / `headers` must not appear in summaries.
3. Assembled prompt includes `<godmode_mcp>` when the MCP section is enabled; guidance must say enable GodMode MCP, not reload an external IDE.
4. On `cursor_cloud`: toggle **Pass workspace MCP** and per-server enable/disable.
5. On SaaS, `GET /api/ai/mcp` reports `mcpFromWorkspace: false` until the switch is enabled (`execution` may be `discovery-only` or `sdk-project` when project settingSources are present). The Pipeline switch must match that resolved value (not force ON).
6. After enabling: `execution` is `bridge-host` on sandboxed SaaS `cursor_cloud` (Bridge customTools; stdio/HTTP), `sdk-inline` on non-sandbox `cursor_cloud`, or `bridge-host` for local/provider. Ask chat to **call** a listed tool; do not accept "reload IDE" as the product path.
7. On hub/SaaS Linux, opted-in **stdio** MCP runs inside the Layer 3 bubblewrap jail (`CODING_TERMINAL_SANDBOX=required`). Connect records `ok: false` if bubblewrap is missing. HTTP/SSE tools still connect outbound from Bridge. The SaaS Pipeline switch still defaults off.
8. Chat still works if MCP config is missing or invalid (soft-fail). An invalid `.godmode/mcp.json` does not fall back to `.cursor/mcp.json`. A saved empty workspace list does not fall back to files.
9. Automations → Hooks are **GodMode** automations only (not Cursor IDE `hooks.json`). Cursor hooks discovery was removed from Page Context.

## Blind eval (#71)

Use [CURSOR_PARITY_EVAL.md](./CURSOR_PARITY_EVAL.md) for IDE vs GodMode scoring on the same model.

---

## Related docs

- [MARKETPLACE.md](./MARKETPLACE.md)
- [SHARED_FEDERATION.md](./SHARED_FEDERATION.md)
- [ONBOARDING.md](./ONBOARDING.md)
- [FEATURES.md](./FEATURES.md)
- [GETTING_STARTED.md](./GETTING_STARTED.md)
- [CHAT_FIRST_SHELL.md](./CHAT_FIRST_SHELL.md)
- [LOCAL_LLM.md](./LOCAL_LLM.md)
- [CURSOR_SUBSCRIPTION.md](./CURSOR_SUBSCRIPTION.md)
- [CURSOR_PARITY_EVAL.md](./CURSOR_PARITY_EVAL.md)
- [AGENT_MEMORY.md](./AGENT_MEMORY.md)
- [OBJECTTYPE_KERNEL.md](./OBJECTTYPE_KERNEL.md)
- [RELEASES.md](./RELEASES.md)
- [../CHANGELOG.md](../CHANGELOG.md)
- [../CONTRIBUTING.md](../CONTRIBUTING.md#what-we-are-looking-for-roadmap-themes)

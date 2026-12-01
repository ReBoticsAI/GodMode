> **Nav note:** Chat-first Directory is primary UX. Metadata Kernel (ObjectType) is the durable contract layer; Graph chrome is not first land ([CHAT_FIRST_SHELL.md](./CHAT_FIRST_SHELL.md), [NAMING.md](./NAMING.md)).

# ObjectType Kernel

The ObjectType kernel is GodMode's contract layer between authenticated consumers
and the services or storage that own platform data. It gives the web app, agents,
plugins, and HTTP clients one discoverable vocabulary without replacing domain
business logic.

## Vocabulary and contracts

- An **ObjectType** declares a stable type name, module, fields, access policy,
  supported CRUD operations, named actions, and its storage adapter.
- A **Field** describes one record value, including its type, validation,
  required or secret status, relationships, and UI hints.
- A **Record** is an ObjectType instance. The portable `RecordRow` contract
  guarantees `id`, `objectType`, and typed `data`; adapters may expose timestamps
  or a resource version as additional fields.
- `contractVersion` revises the public metadata/action contract.
  `schemaVersion` describes the storage schema supplied by an owner; it does not
  perform compatibility checks or run migrations.
- The package and plugin API versions identify the executable contract. Consumers
  must not infer behavior from metadata that the active kernel version does not
  enforce.

ObjectTypes must explicitly declare at least one CRUD operation or named action.
The registry validates definitions before exposing them.

## Registration and storage

Core definitions are grouped by domain under `apps/bridge/src/kernel/domains`.
At startup, the Bridge registers those definitions and binds each one to an
adapter.

There are two storage models:

1. **Adapter-backed ObjectTypes** delegate to existing authoritative services or
   tables. This is the normal migration path for core domains because validation,
   authorization, side effects, and integrations remain in their established
   services.
2. **Native ObjectTypes** materialize SQLite tables from manifest field
   definitions. Native schema evolution is additive only. Removing, renaming, or
   changing the type of a field requires an explicit migration outside the
   generic materializer.

The strict static audit discovers the deployed ObjectTypes (including
`StructureNode` and the chat unlock types). All authenticated durable-domain
mutations cross this kernel boundary. Service-backed adapters preserve
authoritative business logic; that implementation choice does not create a
second mutation path.

**The Graph** is a client R3F viewer over `GET /api/graph/projection`. Default land uses `focusType=architecture`: the versioned catalog (`graph-architecture-catalog.ts`) rooted at **You** ↔ **Intelligence**, with **Chat** bubbles left of that spine and **Hub** on the right fanning independently to **Support**, **Shared**, **Marketplace**, and **Workspaces**. **Workspaces** expand into exemplar **Personal** / **Project** trees with **Agents**, Structure, and Chat (specialized agents are not spine hubs). **Vaults** hold secrets and Bank → Wallet. Account, Cloud, and LLM keys are described on **You**'s Information panel (not separate Graph hubs). Each side fans Structure, Knowledge (including Wiki), Automations, and Calendar directly off You or the agent (no Life hub). **Unlock hubs are not on the map.** Click selects (You / Intelligence open Information; chat and agent nodes with chat WindowSpecs open Chat). Double-click activates other WindowSpec recipes. No secrets or memory bodies on the public map. Authenticated requests may enrich vault-connected booleans and merge a capped live agent/chat neighborhood. Target storage: [SQLITE_UNIVERSE.md](./SQLITE_UNIVERSE.md). Layout sidecars remain in `chat_graph_docs` until registry migration. WebXR and Tickers ([#759](https://github.com/ReBoticsAI/GodMode/issues/759)) are later chrome on this canvas.

### Chat unlock ObjectTypes (retiring)

Capability unlocks (`Unlockable`, `UnlockEntitlement`, `UnlockTransaction`) are a legacy commerce plane for chat chrome gates. They are **removed from The Graph** and first-land chrome is open by default. Full ObjectType retirement is tracked under the SQLite-universe Unlock retirement phase. Do not add new Unlock hubs to the architecture catalog.

Adapters (until removed) live under `apps/bridge/src/kernel/adapters/chat-unlock.ts`.

## Operations and actions

CRUD capabilities are opt-in through `operations`: `list`, `get`, `create`,
`update`, and `delete`. A request is rejected when the ObjectType does not
declare the requested operation.

Actions represent domain behavior that does not fit CRUD. An action declares:

- collection, record, or declared bulk target;
- read, write, destructive, or external effect;
- synchronous or asynchronous execution;
- input and output JSON Schemas;
- allowed roles and whether explicit confirmation is required;
- idempotency and optimistic-concurrency behavior;
- retry, cancellation, sensitive-input, audit, and event metadata where
  applicable.

The dispatcher validates action input, output, and structured errors; authorizes
the caller; enforces confirmation and declared concurrency/version fields;
applies scoped idempotency with expiry and replayed success/failure state;
redacts sensitive audit input; and appends declared durable events.

Asynchronous actions return a durable `OperationRun`. A tenant-aware worker
claims runs with leases and heartbeats, persists attempts and results, enforces
declared timeouts with `AbortSignal`, retries only retryable errors/codes up to
`maxAttempts` with declared backoff, and exposes cancellation only when
`cancellable` is declared. Cancellation aborts an in-process handler and
atomically finalizes both the run and its idempotency record. On startup or
lease expiry, interrupted work is requeued only when retry/idempotency metadata
makes replay safe; unsafe work fails closed with `KERNEL_REPLAY_UNSAFE`.

Declared bulk actions are rejected until an adapter implements their dedicated
execution shape. Deprecation metadata remains descriptive. An adapter that
performs external I/O must honor the supplied abort signal for prompt physical
cancellation; the host still prevents a cancelled run from being finalized as
successful.

## Security and tenancy

Every kernel request carries an `OperationContext`, including tenant, user,
roles, source, request and idempotency keys, expected version, confirmation
state, installed plugin IDs, and system capability where applicable.

Authorization is layered:

1. authenticated route or trusted system entry point;
2. tenant visibility and ObjectType access policy;
3. operation or action role and confirmation policy;
4. adapter/service authorization and data scoping.

Plugin ObjectTypes are visible only to tenants where their owning plugin is
installed. Definition replacement is ownership checked and atomic. Plugin
activation records separate durable lifecycle steps with compensation.
Marketplace clone acquisition uses an idempotent cross-database saga: Cloud and
Workspace steps are recorded independently and resume safely after interruption
instead of pretending SQLite files share one transaction. Native plugin tables
and records are intentionally retained on uninstall so reinstall and recovery
do not destroy Workspace data.

Shared-resource adapters resolve the exact active grant and owner database for
each resource. Viewers receive read parity, editors mutate the owner's record,
and missing, revoked, expired, wrong-kind, guessed-ID, or clone access fails
closed. A caller's role in its own tenant never upgrades a share grant.

Secret fields and declared sensitive action paths are redacted from logs and
audit payloads. Plugin custom Express routes are outside generic Record dispatch;
their authors must enforce authentication, tenant boundaries, and installed
plugin visibility explicitly.

Declared action events are stored durably. The relay leases each event and
records a receipt per named consumer only after that consumer succeeds. A retry
skips completed consumers and resumes the unfinished set; this is durable
at-least-once delivery with per-consumer idempotent receipts, not exactly-once
delivery. Generic `object.record.*` notifications use the in-memory event bus.

## Consumers

The generic API exposes discovery plus:

- CRUD at `/api/records/:objectType` and
  `/api/records/:objectType/:id`;
- collection actions at
  `/api/records/:objectType/actions/:action`;
- record actions at
  `/api/records/:objectType/:id/actions/:action`.

Action input is the request body itself, not `{ "input": ... }`.
Action clients provide `Idempotency-Key`, `If-Match`, and
`X-Kernel-Confirmation` headers when required by the declared contract.

ObjectType metadata also powers generated AI CRUD/action tools, capability
discovery, plugin runtime registrations, and generic web list/form pages. Bridge
and web plugins receive a typed kernel client with `apiVersion: 1`; executable
plugins may declare `kernelApiVersion`, and unsupported future versions are
rejected during manifest validation.
`StructureNode.object_type` chooses generic Record rendering; `segment` remains
the URL segment.

## UI and agent parity

Ship durable capabilities once on the kernel (or a narrow authenticated Bridge
route with the same contract), then consume them from both places:

1. **Web UI** forms and wizards call the same action/input schema.
2. **Agents** use generated ObjectType tools, `run_record_action`, or thin wrappers
   that delegate to the same handler (not parallel static git/GitHub tools for the
   same mutation).

External systems (GitHub PR, Stripe, file transport) belong inside action handlers
or documented protocol exceptions. Community Marketplace catalog submit is the
reference: Sell → **Submit to Community catalog** and Intelligence
`prepare_community_catalog_submission` / `submit_community_catalog_submission`
(aliases) plus generated `marketplace_catalog_prepare_submission` /
`marketplace_catalog_submit_submission` all call
`MarketplaceCatalog.prepare_submission` / `submit_submission`, which wrap
`marketplace-catalog-submission.ts`. `submit_submission` runs as durable
`OperationRun` (`execution: "async"`) so long GitHub fork/PR work survives
across the request boundary; `prepare_submission` stays sync for Sell Preview.
Vault **Connect GitHub** uses
`GithubIntegration.status` / `start_connect` / `disconnect` (OAuth browser
callback remains a protocol exception).

The release subsystem follows the same boundary. `Release` exposes verified
read-only release metadata, while singleton `InstallationUpdateState` owns
administrator/system actions for discovery, configuration, download, defer,
skip, preflight, snapshot, and host-supervisor handoff. Network and filesystem
work uses durable `OperationRun` execution. The privileged supervisor replaces
containers or services outside Bridge and returns update/rollback evidence to
the kernel state machine.

## Completed migration and protocol exceptions

At the completion baseline, the strict audits discover 78 core ObjectTypes and
report 0 legacy routes, 0 legacy callers, 0 unmatched mutation callers, and 0
direct writes in audited entry points. Tenant registries can expose additional
ObjectTypes from installed executable or declarative plugins. Five domain
routes remain as verified kernel delegates, not compatibility shims. Exact
declaration/handler parity is tested for every core adapter.

Some wire protocols cannot be represented as JSON Record responses. Live chat
uses WebSocket/token streaming; DM upload/download transfers multipart or binary
bytes; authentication establishes or invalidates cookies; typing presence is
ephemeral; analytics POST carries a read-only query; signed external charting
dispatch is a command transport; SaaS Stripe checkout/portal/webhooks are payment
transport; and Marketplace Stripe/PayPal webhooks plus the public Official
catalog JSON are commerce/catalog transport. These are explicit, narrow
protocol exceptions. Their durable domain effects use kernel CRUD/actions where
applicable (`MarketplaceOrder`, `MarketplaceListing`, `CatalogInstall`,
`MarketplaceSellerAccount`, `MarketplaceCatalog`, `GithubIntegration`); binary, stream, and provider redirects are not
themselves Record CRUD.

## Plugin author checklist

1. Prefer `scaffold_plugin` `domain` + `host.openPluginDb` for plugin-owned business data.
   Native workspace ObjectType tables require the records scaffold stamps
   (`scaffoldTemplate: "records"` and `dataPlane: "core-records"`). Build/activate/seed
   and CI reject native tables otherwise, including `dataPlane: "core-records"` alone.
2. Register an executable adapter for service-backed behavior (adapters may
   façade into plugin SQLite).
3. Declare only operations and actions the adapter implements.
4. Supply strict schemas, roles, confirmation, idempotency, concurrency, and
   sensitive-input metadata.
5. Use generated discovery and action tools instead of adding static mutation
   tools when possible.
6. Declare `kernelApiVersion: 1` for executable clients and use `api.kernel`
   rather than legacy mutation URLs.
7. Treat `tenantMigrations` as manifest metadata unless a specific host runner is
   documented; it is not a general migration framework.
8. Back up persistent data before schema or deployment changes and test install,
   uninstall, reinstall, and tenant isolation.

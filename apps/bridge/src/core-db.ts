import fs from "node:fs";
import { randomBytes } from "node:crypto";
import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import { config } from "./config.js";
import { configureDbPragmas, logDbConfig } from "./services/db-config.js";
import { backfillWelcomeWikiPages } from "./services/welcome-wiki.js";
import { backfillPlatformWikiPages } from "./services/platform-wiki-seed.js";
import {
  addCol,
  columnExists,
  runMigrations,
  tableExists,
  type Migration,
} from "./services/db-migrations.js";
import { ensureAuthSecuritySchema } from "./services/auth/mfa-and-tokens.js";
import { migrateHubTablesFromCore } from "./host-users-db.js";
import { ensureChatUnlockTables } from "./services/chat-unlock-schema.js";
import { ensureTrialInferenceTables } from "./services/trial-inference-schema.js";
import { ensureGraphLeaderboardTables } from "./services/graph-missions-schema.js";

export type MembershipRole = "viewer" | "editor" | "owner";
export type ShareGrantRole = "viewer" | "editor" | "owner";
export type MarketplaceListingKind =
  | "plugin"
  | "agent"
  | "department"
  | "division"
  | "page"
  | "skill"
  | "rule"
  | "artifact"
  | "workflow"
  | "adapter"
  | "dataset"
  | "knowledge"
  | "promptflow"
  | "bundle"
  | "connector_package"
  | "inference"
  | "model"
  | "user_calendar"
  | "user_tasks";

export type DeliveryMode = "clone" | "live";
export type PricingModel = "one_time" | "subscription" | "metered";
export type EntitlementStatus = "active" | "expired" | "cancelled";

export interface CoreUser {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  is_admin: number;
  /** scrypt password hash (`scrypt$<saltHex>$<hashHex>`); null for OAuth-only users. */
  password_hash: string | null;
  /** Platform admin can disable SaaS customer login without deleting the account. */
  access_disabled: number;
  /** Optional human-readable suspend reason shown on login when access_disabled. */
  access_disabled_reason: string | null;
  last_seen_at: string | null;
  /** Soft-delete timestamp; login blocked while set. */
  deleted_at: string | null;
  /** null | pending_wipe after soft-delete scheduled for retention hard wipe. */
  deletion_status: string | null;
  /** ISO timestamp when email was verified; null = unverified. */
  email_verified_at: string | null;
  /**
   * 1 while this row is a public-graph visitor. Signup clears it in place.
   * 0 for permanent accounts, including the install `system-local` user.
   */
  is_temporary: number;
  /** Cloud-wide @username (lowercase); null until claimed. */
  username: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreUserProfile {
  user_id: string;
  headline: string | null;
  bio: string | null;
  pronouns: string | null;
  location: string | null;
  timezone: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  website: string | null;
  twitter: string | null;
  github: string | null;
  linkedin: string | null;
  emoji: string | null;
  birthday: string | null;
  languages: string | null;
  interests: string | null;
  values: string | null;
  goals: string | null;
  personality_notes: string | null;
  decision_style: string | null;
  risk_tolerance: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreTenant {
  id: string;
  name: string;
  slug: string;
  is_operator: number;
  owner_user_id: string;
  created_at: string;
  updated_at: string;
}

export interface CoreTenantMembership {
  user_id: string;
  tenant_id: string;
  role: MembershipRole;
  created_at: string;
}

export interface CoreSession {
  id: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface CoreCreditWallet {
  user_id: string;
  balance: number;
  updated_at: string;
}

export interface CoreMarketplaceListing {
  id: string;
  seller_user_id: string;
  seller_tenant_id: string;
  kind: MarketplaceListingKind;
  resource_id: string;
  title: string;
  description: string | null;
  price_credits: number;
  price_cents: number;
  currency: string;
  seller_kind: "official" | "user";
  catalog_entry_id: string | null;
  bundle_json: string;
  visibility: string;
  status: string;
  delivery_mode: DeliveryMode;
  pricing_model: PricingModel;
  price_period: string | null;
  meter_unit: string | null;
  meter_rate: number | null;
  license: string | null;
  inference_endpoint_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreMarketplaceOrder {
  id: string;
  listing_id: string | null;
  catalog_entry_id: string | null;
  buyer_user_id: string;
  buyer_tenant_id: string;
  seller_user_id: string | null;
  seller_kind: "official" | "user";
  amount_cents: number;
  platform_fee_cents: number;
  currency: string;
  provider: "stripe" | "paypal" | "crypto";
  provider_ref: string | null;
  crypto_tx_hash: string | null;
  status: string;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreMarketplaceSellerAccount {
  id: string;
  user_id: string;
  stripe_connect_account_id: string | null;
  paypal_merchant_id: string | null;
  metamask_address: string | null;
  payout_preference: "stripe" | "paypal" | "crypto" | null;
  onboarding_status: string;
  public_handle: string | null;
  tos_accepted_version: string | null;
  tos_accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreMarketplaceEntitlement {
  id: string;
  listing_id: string;
  buyer_user_id: string;
  buyer_tenant_id: string;
  kind: MarketplaceListingKind;
  owner_tenant_id: string;
  owner_user_id: string;
  resource_kind: MarketplaceListingKind;
  resource_id: string;
  share_grant_id: string;
  pricing_model: PricingModel;
  status: EntitlementStatus;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreInferenceEndpoint {
  id: string;
  owner_tenant_id: string;
  owner_user_id: string;
  name: string;
  base_model_path: string;
  adapter_ids_json: string;
  meter_unit: string;
  meter_rate: number;
  capacity_hint: number;
  status: string;
  created_at: string;
}

export interface CoreShareGrant {
  id: string;
  owner_tenant_id: string;
  owner_user_id: string;
  resource_kind: MarketplaceListingKind;
  resource_id: string;
  grantee_user_id: string | null;
  grantee_tenant_id: string | null;
  role: ShareGrantRole;
  bridge_url: string | null;
  federation_token: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export type CoreDatabase = Database.Database;

let coreDbSingleton: CoreDatabase | null = null;

export function initCoreDb(): CoreDatabase {
  if (coreDbSingleton) return coreDbSingleton;

  fs.mkdirSync(config.dataDir, { recursive: true });
  const db = new Database(config.cloudDbPath);
  configureDbPragmas(db);
  logDbConfig(db);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      is_admin INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT,
      access_disabled INTEGER NOT NULL DEFAULT 0,
      access_disabled_reason TEXT,
      last_seen_at TEXT,
      deleted_at TEXT,
      deletion_status TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS oauth_accounts (
      provider TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      access_token TEXT,
      refresh_token TEXT,
      token_expires_at TEXT,
      profile_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (provider, provider_user_id)
    );
    CREATE INDEX IF NOT EXISTS oauth_accounts_user_idx ON oauth_accounts(user_id);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id, expires_at);

    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      is_operator INTEGER NOT NULL DEFAULT 0,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS tenants_owner_idx ON tenants(owner_user_id);

    CREATE TABLE IF NOT EXISTS tenant_memberships (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, tenant_id)
    );
    CREATE INDEX IF NOT EXISTS tenant_memberships_tenant_idx
      ON tenant_memberships(tenant_id, role);

    CREATE TABLE IF NOT EXISTS credit_wallets (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      balance INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS credit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      ref_type TEXT,
      ref_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS credit_ledger_user_idx
      ON credit_ledger(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketplace_listings (
      id TEXT PRIMARY KEY,
      seller_user_id TEXT NOT NULL REFERENCES users(id),
      seller_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      kind TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      price_credits INTEGER NOT NULL DEFAULT 0,
      bundle_json TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'public',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_listings_status_idx
      ON marketplace_listings(status, visibility, created_at DESC);
    CREATE INDEX IF NOT EXISTS marketplace_listings_seller_status_idx
      ON marketplace_listings(seller_user_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketplace_purchases (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES marketplace_listings(id),
      buyer_user_id TEXT NOT NULL REFERENCES users(id),
      buyer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      price_credits INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_purchases_buyer_idx
      ON marketplace_purchases(buyer_user_id, created_at DESC);

    -- Durable coordinator for clone acquisitions that span core + one tenant DB.
    -- Each database commits only its owned writes, audit, and outbox atomically;
    -- receipts allow the coordinator to safely resume after process failure.
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_operations (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      buyer_user_id TEXT NOT NULL,
      buyer_tenant_id TEXT NOT NULL,
      listing_bundle_json TEXT NOT NULL,
      listing_title TEXT NOT NULL,
      status TEXT NOT NULL,
      imported_kind TEXT,
      imported_id TEXT,
      purchase_id TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT,
      UNIQUE (buyer_tenant_id, buyer_user_id, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS marketplace_acquisition_status_idx
      ON marketplace_acquisition_operations(status, updated_at);
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_steps (
      operation_id TEXT NOT NULL,
      step_name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (operation_id, step_name)
    );
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_audit (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      owner_database TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS marketplace_acquisition_outbox (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS share_grants (
      id TEXT PRIMARY KEY,
      owner_tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      resource_kind TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      grantee_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      grantee_tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'viewer',
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        (grantee_user_id IS NOT NULL AND grantee_tenant_id IS NULL)
        OR (grantee_user_id IS NULL AND grantee_tenant_id IS NOT NULL)
      )
    );
    CREATE INDEX IF NOT EXISTS share_grants_grantee_user_idx
      ON share_grants(grantee_user_id, resource_kind, resource_id);
    CREATE INDEX IF NOT EXISTS share_grants_grantee_tenant_idx
      ON share_grants(grantee_tenant_id, resource_kind, resource_id);
    CREATE INDEX IF NOT EXISTS share_grants_owner_resource_idx
      ON share_grants(owner_tenant_id, resource_kind, resource_id);

    CREATE TABLE IF NOT EXISTS platform_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Paid Checkout → one signup entitlement (INSTALLATION_SURFACE=saas). No invite codes.
    CREATE TABLE IF NOT EXISTS saas_entitlements (
      id TEXT PRIMARY KEY,
      email TEXT,
      stripe_session_id TEXT NOT NULL UNIQUE,
      stripe_customer_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('pending', 'consumed', 'revoked')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      consumed_at TEXT,
      consumed_by_user_id TEXT REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS saas_entitlements_email_idx
      ON saas_entitlements(email);
    CREATE INDEX IF NOT EXISTS saas_entitlements_status_idx
      ON saas_entitlements(status);

    -- Live Stripe subscription state for GodMode Cloud (INSTALLATION_SURFACE=saas).
    CREATE TABLE IF NOT EXISTS saas_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      email TEXT,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT UNIQUE,
      stripe_session_id TEXT,
      plan_id TEXT,
      price_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      current_period_end TEXT,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      access_revoked INTEGER NOT NULL DEFAULT 0,
      past_due_since TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS saas_subscriptions_user_idx
      ON saas_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS saas_subscriptions_customer_idx
      ON saas_subscriptions(stripe_customer_id);
    CREATE INDEX IF NOT EXISTS saas_subscriptions_status_idx
      ON saas_subscriptions(status);

    -- Cross-tenant registry for opt-in collaborative chat sessions. A session's
    -- chat + artifacts live in the INITIATOR's tenant DB (home_tenant_id); other
    -- participants route their reads/writes to that home DB. Stored in core so it
    -- is resolvable across tenants.
    CREATE TABLE IF NOT EXISTS shared_chat_sessions (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL UNIQUE,
      home_tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL,
      created_by_user_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS shared_chat_sessions_chat_idx
      ON shared_chat_sessions(chat_id);
    CREATE INDEX IF NOT EXISTS shared_chat_sessions_agent_idx
      ON shared_chat_sessions(agent_id);

    -- Hub surfaces (DMs, Support, Notifications, platform groups) live in
    -- host Users.sqlite after Epic #499. Legacy rows are migrated on boot.

    CREATE TABLE IF NOT EXISTS marketplace_entitlements (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES marketplace_listings(id),
      buyer_user_id TEXT NOT NULL REFERENCES users(id),
      buyer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      kind TEXT NOT NULL,
      owner_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      resource_kind TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      share_grant_id TEXT NOT NULL REFERENCES share_grants(id) ON DELETE CASCADE,
      pricing_model TEXT NOT NULL DEFAULT 'one_time',
      status TEXT NOT NULL DEFAULT 'active',
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_entitlements_buyer_idx
      ON marketplace_entitlements(buyer_user_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS inference_endpoints (
      id TEXT PRIMARY KEY,
      owner_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      base_model_path TEXT NOT NULL,
      adapter_ids_json TEXT NOT NULL DEFAULT '[]',
      meter_unit TEXT NOT NULL DEFAULT 'request',
      meter_rate INTEGER NOT NULL DEFAULT 1,
      capacity_hint INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS inference_endpoints_owner_idx
      ON inference_endpoints(owner_tenant_id, status);

    CREATE TABLE IF NOT EXISTS inference_usage (
      id TEXT PRIMARY KEY,
      endpoint_id TEXT NOT NULL REFERENCES inference_endpoints(id),
      buyer_user_id TEXT NOT NULL REFERENCES users(id),
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      requests INTEGER NOT NULL DEFAULT 1,
      credits_charged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS inference_usage_endpoint_idx
      ON inference_usage(endpoint_id, created_at DESC);

    -- Registry of bridge connections for hardware-bound plugin federation.
    -- Bridge (never SC directly): 'local' is this Bridge's own SC stack;
    -- 'remote' proxies another Bridge's federation API (peer URL + token).
    CREATE TABLE IF NOT EXISTS bridge_connections (
      id TEXT PRIMARY KEY,
      owner_tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      label TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'local',
      remote_bridge_url TEXT,
      remote_bridge_token TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      last_seen_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS bridge_connections_owner_idx
      ON bridge_connections(owner_tenant_id, status);

    -- Extended, social-network-style profile fields for a user. One row per
    -- user; display_name + avatar_url stay on the users table so existing
    -- member/lookup queries keep working.
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      headline TEXT,
      bio TEXT,
      pronouns TEXT,
      location TEXT,
      timezone TEXT,
      phone TEXT,
      company TEXT,
      job_title TEXT,
      website TEXT,
      twitter TEXT,
      github TEXT,
      linkedin TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Append-only platform event log feeding the autonomy (hooks) engine.
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      actor_kind TEXT NOT NULL CHECK (actor_kind IN ('user', 'agent', 'system')),
      actor_id TEXT,
      tenant_id TEXT,
      payload_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS events_type_idx ON events(type, created_at DESC);
    CREATE INDEX IF NOT EXISTS events_tenant_idx ON events(tenant_id, created_at DESC);

    -- Trigger -> condition -> action automations owned by a user or an agent.
    CREATE TABLE IF NOT EXISTS hooks (
      id TEXT PRIMARY KEY,
      owner_kind TEXT NOT NULL CHECK (owner_kind IN ('user', 'agent')),
      owner_id TEXT NOT NULL,
      owner_tenant_id TEXT,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('event', 'schedule')),
      event_type TEXT,
      schedule_cron TEXT,
      condition_json TEXT,
      action_kind TEXT NOT NULL CHECK (action_kind IN ('notify', 'run_agent', 'run_workflow', 'send_message', 'webhook', 'gate')),
      action_config_json TEXT,
      rate_limit_per_hour INTEGER,
      require_approval INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_fired_at TEXT
    );
    CREATE INDEX IF NOT EXISTS hooks_owner_idx ON hooks(owner_kind, owner_id);
    CREATE INDEX IF NOT EXISTS hooks_event_idx
      ON hooks(trigger_kind, enabled, event_type);

    -- Audit/execution log for hook firings.
    CREATE TABLE IF NOT EXISTS hook_runs (
      id TEXT PRIMARY KEY,
      hook_id TEXT NOT NULL REFERENCES hooks(id) ON DELETE CASCADE,
      event_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('success', 'error', 'skipped', 'pending_approval')),
      detail TEXT,
      result_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS hook_runs_hook_idx
      ON hook_runs(hook_id, created_at DESC);

    -- Internal/external knowledge base pages.
    CREATE TABLE IF NOT EXISTS wiki_pages (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      space TEXT,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      body_markdown TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'internal'
        CHECK (visibility IN ('internal', 'external')),
      author_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (visibility, slug)
    );
    CREATE INDEX IF NOT EXISTS wiki_pages_scope_idx
      ON wiki_pages(tenant_id, visibility, updated_at DESC);

    CREATE TABLE IF NOT EXISTS wiki_revisions (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES wiki_pages(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body_markdown TEXT NOT NULL DEFAULT '',
      author_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS wiki_revisions_page_idx
      ON wiki_revisions(page_id, created_at DESC);
  `);

  runMigrations(db, CORE_MIGRATIONS);

  // Host Users.sqlite: hub surfaces (DMs, Support, Notifications, groups).
  migrateHubTablesFromCore(db);

  coreDbSingleton = db;
  // After singleton so getTenantDb → getCloudDb works during wiki Workspace writes.
  backfillWelcomeWikiPages(db);
  // Refresh platform feature wiki from docs/features/*.md for existing tenants.
  backfillPlatformWikiPages(db);
  return db;
}

export const CORE_MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "core_user_columns_v1", up: ensureCoreUserColumns },
  { version: 2, name: "core_marketplace_columns_v1", up: ensureCoreMarketplaceColumns },
  { version: 3, name: "core_dm_agent_columns_v1", up: ensureDmAgentColumns },
  {
    version: 4,
    name: "core_hooks_workflow_action_v1",
    up: ensureHooksRunWorkflowAction,
    foreignKeysOff: true,
  },
  {
    version: 5,
    name: "core_dm_members_agent_fk_v1",
    up: ensureDmMembersAgentFkFix,
    foreignKeysOff: true,
  },
  {
    version: 6,
    name: "core_wiki_tenant_slugs_v1",
    up: ensureWikiPerTenantSlugIndexes,
    foreignKeysOff: true,
  },
  { version: 7, name: "core_wiki_search_v1", up: ensureWikiSearchAndProposals },
  { version: 8, name: "core_oss_platform_v2", up: ensureOssPlatformV2Tables },
  { version: 9, name: "core_release_flow_v1", up: ensureReleaseFlowTables },
  { version: 10, name: "core_saas_subscriptions_v1", up: ensureSaasSubscriptionSchema },
  { version: 11, name: "core_marketplace_commerce_v1", up: ensureMarketplaceCommerceSchema },
  { version: 12, name: "core_auth_security_v1", up: ensureAuthSecurityMigration },
  { version: 13, name: "core_embed_queue_v1", up: ensureEmbedQueueSchema },
  {
    version: 14,
    name: "core_hooks_gate_action_v1",
    up: ensureHooksGateAction,
    foreignKeysOff: true,
  },
  {
    version: 15,
    name: "core_marketplace_listing_indexes_v1",
    up: ensureMarketplaceListingIndexes,
  },
  {
    version: 16,
    name: "core_marketplace_seller_verified_columns_v1",
    up: ensureMarketplaceSellerVerifiedColumns,
  },
  {
    version: 17,
    name: "core_marketplace_guest_delivery_grants_v1",
    up: ensureMarketplaceGuestDeliveryGrants,
  },
  {
    version: 18,
    name: "core_marketplace_live_bind_columns_v1",
    up: ensureMarketplaceLiveBindColumns,
  },
  {
    version: 19,
    name: "core_marketplace_seller_public_handle_v1",
    up: ensureMarketplaceSellerPublicHandle,
  },
  {
    version: 20,
    name: "core_seller_link_v1",
    up: ensureSellerLinkMigration,
  },
  {
    version: 21,
    name: "core_marketplace_seller_listing_tenant_v1",
    up: ensureMarketplaceSellerListingTenantColumn,
  },
  {
    version: 22,
    name: "core_ai_queue_index_v1",
    up: ensureAiQueueIndexSchema,
  },
  {
    version: 23,
    name: "core_saas_past_due_since_v1",
    up: ensureSaasPastDueSinceColumn,
  },
  {
    version: 24,
    name: "core_saas_account_lifecycle_v1",
    up: ensureSaasAccountLifecycleSchema,
  },
  {
    version: 25,
    name: "core_marketplace_delivery_claim_count_v1",
    up: ensureMarketplaceDeliveryClaimCount,
  },
  {
    version: 26,
    name: "core_chat_unlock_v1",
    up: ensureChatUnlockTables,
  },
  {
    version: 27,
    name: "core_trial_inference_v1",
    up: ensureTrialInferenceTables,
  },
  {
    version: 28,
    name: "core_graph_leaderboard_v1",
    up: ensureGraphLeaderboardTables,
  },
  {
    version: 29,
    name: "core_visitor_users_v1",
    up: ensureVisitorUserColumn,
  },
  {
    version: 30,
    name: "core_public_handles_v1",
    up: ensurePublicHandlesMigration,
  },
  {
    version: 31,
    name: "core_remove_thegame_handle_v1",
    up: removeThegamePublicHandle,
  },
];

/** Public-graph visitors: a real user row that signup converts in place. */
function ensureVisitorUserColumn(db: CoreDatabase): void {
  addCol(db, "users", "is_temporary", "INTEGER NOT NULL DEFAULT 0");
}

/** Ecosystem @username registry + denormalized users.username. */
function ensurePublicHandlesMigration(db: CoreDatabase): void {
  addCol(db, "users", "username", "TEXT");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_uidx
      ON users(username) WHERE username IS NOT NULL;
    CREATE TABLE IF NOT EXISTS public_handles (
      handle TEXT PRIMARY KEY,
      subject_kind TEXT NOT NULL CHECK (subject_kind IN ('user', 'agent')),
      subject_id TEXT NOT NULL,
      agent_tenant_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS public_handles_subject_uidx
      ON public_handles(subject_kind, subject_id);
  `);
}

/** Retire the built-in #thegame channel bot handle without touching user claims. */
function removeThegamePublicHandle(db: CoreDatabase): void {
  if (!tableExists(db, "public_handles")) return;
  db.prepare(
    `DELETE FROM public_handles
      WHERE handle='thegame' OR (subject_kind='agent' AND subject_id='channel-thegame')`
  ).run();
}

/** Cross-tenant AI queue discovery pointers (#737). Job payloads stay in workspace DBs. */
function ensureAiQueueIndexSchema(db: CoreDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_queue_index (
      job_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'done', 'error')),
      priority INTEGER NOT NULL DEFAULT 0,
      workflow_id TEXT,
      run_after TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_queue_index_pending_idx
      ON ai_queue_index(status, priority DESC, created_at ASC);
    CREATE INDEX IF NOT EXISTS ai_queue_index_tenant_status_idx
      ON ai_queue_index(tenant_id, status);
    CREATE INDEX IF NOT EXISTS ai_queue_index_workflow_status_idx
      ON ai_queue_index(workflow_id, status);
  `);
}

function ensureSellerLinkMigration(db: CoreDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS seller_link_devices (
      device_code_hash TEXT PRIMARY KEY,
      user_code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS seller_link_devices_user_code_idx
      ON seller_link_devices(user_code);
    CREATE TABLE IF NOT EXISTS seller_link_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_code_hash TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS seller_link_tokens_user_idx
      ON seller_link_tokens(user_id);
  `);
}
function ensureEmbedQueueSchema(db: CoreDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS embed_queue (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT '',
      profile TEXT NOT NULL DEFAULT 'memory'
        CHECK (profile IN ('memory', 'code')),
      lane TEXT NOT NULL DEFAULT 'backfill'
        CHECK (lane IN ('interactive', 'backfill')),
      priority INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'done', 'error')),
      target_kind TEXT NOT NULL
        CHECK (target_kind IN ('memory', 'wiki', 'code_chunk')),
      target_id TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS embed_queue_status_lane_idx
      ON embed_queue(status, lane, created_at ASC);
    CREATE INDEX IF NOT EXISTS embed_queue_tenant_status_idx
      ON embed_queue(tenant_id, status);
    CREATE INDEX IF NOT EXISTS embed_queue_target_pending_idx
      ON embed_queue(target_kind, target_id, status);
  `);
}

function ensureCoreUserColumns(db: CoreDatabase): void {
  ensureUsersIsAdminColumn(db);
  ensureUsersPasswordHashColumn(db);
  ensureUserProfileExtendedColumns(db);
}

/** SaaS subscription rows + user access/last-seen columns for GodMode Cloud. */
function ensureSaasSubscriptionSchema(db: CoreDatabase): void {
  addCol(db, "users", "access_disabled", "INTEGER NOT NULL DEFAULT 0");
  addCol(db, "users", "last_seen_at", "TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      email TEXT,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT UNIQUE,
      stripe_session_id TEXT,
      plan_id TEXT,
      price_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      current_period_end TEXT,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      access_revoked INTEGER NOT NULL DEFAULT 0,
      past_due_since TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS saas_subscriptions_user_idx
      ON saas_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS saas_subscriptions_customer_idx
      ON saas_subscriptions(stripe_customer_id);
    CREATE INDEX IF NOT EXISTS saas_subscriptions_status_idx
      ON saas_subscriptions(status);
  `);
  ensureSaasPastDueSinceColumn(db);
}

/** Clock start for past_due grace (#729). Idempotent addCol for DBs that already ran v10. */
function ensureSaasPastDueSinceColumn(db: CoreDatabase): void {
  if (!tableExists(db, "saas_subscriptions")) return;
  addCol(db, "saas_subscriptions", "past_due_since", "TEXT");
}

/** Suspend reason, soft-delete, deletion requests, lifecycle audit (#729). */
function ensureSaasAccountLifecycleSchema(db: CoreDatabase): void {
  if (tableExists(db, "users")) {
    addCol(db, "users", "access_disabled_reason", "TEXT");
    addCol(db, "users", "deleted_at", "TEXT");
    addCol(db, "users", "deletion_status", "TEXT");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_deletion_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'canceled', 'fulfilled', 'rejected')),
      reason TEXT,
      requested_at TEXT NOT NULL DEFAULT (datetime('now')),
      fulfilled_at TEXT,
      fulfilled_by_user_id TEXT,
      notes TEXT
    );
    CREATE INDEX IF NOT EXISTS account_deletion_requests_user_idx
      ON account_deletion_requests(user_id);
    CREATE INDEX IF NOT EXISTS account_deletion_requests_status_idx
      ON account_deletion_requests(status);

    CREATE TABLE IF NOT EXISTS saas_lifecycle_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id TEXT,
      action TEXT NOT NULL,
      target_user_id TEXT,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS saas_lifecycle_audit_created_idx
      ON saas_lifecycle_audit(created_at DESC);
  `);
}

function ensureCoreMarketplaceColumns(db: CoreDatabase): void {
  ensureMarketplaceListingEconomyColumns(db);
  ensureShareGrantFederationColumns(db);
}

/**
 * Idempotent migration: databases created before the `run_workflow` hook action
 * existed carry a CHECK constraint that rejects it. SQLite cannot alter a CHECK
 * in place, so rebuild the hooks table with the widened constraint (preserving
 * rows and the hook_runs FK reference by name). No-op once the constraint allows
 * `run_workflow`.
 */
function ensureHooksGateAction(db: CoreDatabase): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='hooks'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'gate'")) return;
  ensureHooksRunWorkflowAction(db);
  const next = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='hooks'")
    .get() as { sql?: string } | undefined;
  if (!next?.sql || next.sql.includes("'gate'")) return;
  db.exec(`
      DROP TABLE IF EXISTS hooks_new;
      CREATE TABLE hooks_new (
        id TEXT PRIMARY KEY,
        owner_kind TEXT NOT NULL CHECK (owner_kind IN ('user', 'agent')),
        owner_id TEXT NOT NULL,
        owner_tenant_id TEXT,
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('event', 'schedule')),
        event_type TEXT,
        schedule_cron TEXT,
        condition_json TEXT,
        action_kind TEXT NOT NULL CHECK (action_kind IN ('notify', 'run_agent', 'run_workflow', 'send_message', 'webhook', 'gate')),
        action_config_json TEXT,
        rate_limit_per_hour INTEGER,
        require_approval INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_fired_at TEXT
      );
      INSERT INTO hooks_new SELECT * FROM hooks;
      DROP TABLE hooks;
      ALTER TABLE hooks_new RENAME TO hooks;
      CREATE INDEX IF NOT EXISTS hooks_owner_idx ON hooks(owner_kind, owner_id);
      CREATE INDEX IF NOT EXISTS hooks_event_idx
        ON hooks(trigger_kind, enabled, event_type);
  `);
}

function ensureHooksRunWorkflowAction(db: CoreDatabase): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='hooks'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'run_workflow'")) return;

  db.exec(`
      DROP TABLE IF EXISTS hooks_new;
      CREATE TABLE hooks_new (
        id TEXT PRIMARY KEY,
        owner_kind TEXT NOT NULL CHECK (owner_kind IN ('user', 'agent')),
        owner_id TEXT NOT NULL,
        owner_tenant_id TEXT,
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('event', 'schedule')),
        event_type TEXT,
        schedule_cron TEXT,
        condition_json TEXT,
        action_kind TEXT NOT NULL CHECK (action_kind IN ('notify', 'run_agent', 'run_workflow', 'send_message', 'webhook', 'gate')),
        action_config_json TEXT,
        rate_limit_per_hour INTEGER,
        require_approval INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_fired_at TEXT
      );
      INSERT INTO hooks_new SELECT * FROM hooks;
      DROP TABLE hooks;
      ALTER TABLE hooks_new RENAME TO hooks;
      CREATE INDEX IF NOT EXISTS hooks_owner_idx ON hooks(owner_kind, owner_id);
      CREATE INDEX IF NOT EXISTS hooks_event_idx
        ON hooks(trigger_kind, enabled, event_type);
  `);
}

/** Idempotent migration for databases created before is_admin existed. */
function ensureUsersIsAdminColumn(db: CoreDatabase): void {
  addCol(db, "users", "is_admin", "INTEGER NOT NULL DEFAULT 0");
}

/** Idempotent migration for extended user_profiles columns. */
function ensureUserProfileExtendedColumns(db: CoreDatabase): void {
  const add = (name: string, def: string) => {
    addCol(db, "user_profiles", name, def);
  };
  add("emoji", "TEXT");
  add("birthday", "TEXT");
  add("languages", "TEXT");
  add("interests", "TEXT");
  add("values", "TEXT");
  add("goals", "TEXT");
  add("personality_notes", "TEXT");
  add("decision_style", "TEXT");
  add("risk_tolerance", "TEXT");
}

/** Idempotent migration for databases created before password_hash existed. */
function ensureUsersPasswordHashColumn(db: CoreDatabase): void {
  addCol(db, "users", "password_hash", "TEXT");
}

/** Idempotent migration for marketplace economy columns. */
function ensureMarketplaceListingEconomyColumns(db: CoreDatabase): void {
  addCol(db, "marketplace_listings", "delivery_mode", "TEXT NOT NULL DEFAULT 'clone'");
  addCol(db, "marketplace_listings", "pricing_model", "TEXT NOT NULL DEFAULT 'one_time'");
  addCol(db, "marketplace_listings", "price_period", "TEXT");
  addCol(db, "marketplace_listings", "meter_unit", "TEXT");
  addCol(db, "marketplace_listings", "meter_rate", "INTEGER");
  addCol(db, "marketplace_listings", "license", "TEXT");
  addCol(db, "marketplace_listings", "inference_endpoint_id", "TEXT");
  // Also applied by migration 18 for DBs that already ran marketplace columns v1.
  ensureMarketplaceLiveBindColumns(db);
}

/** Community Live Share pin/bind columns (#596). Idempotent; required as its own migration. */
function ensureMarketplaceLiveBindColumns(db: CoreDatabase): void {
  addCol(db, "marketplace_listings", "catalog_plugin_ref", "TEXT");
  addCol(db, "marketplace_listings", "catalog_plugin_digest", "TEXT");
  addCol(db, "marketplace_listings", "live_resource_id", "TEXT");
  addCol(db, "marketplace_listings", "live_bundle_digest", "TEXT");
  addCol(db, "marketplace_listings", "live_bound_at", "TEXT");
}

/** Opaque public storefront handle for marketing + Stripe business_profile.url (#688). */
function ensureMarketplaceSellerPublicHandle(db: CoreDatabase): void {
  if (!tableExists(db, "marketplace_seller_accounts")) return;
  addCol(db, "marketplace_seller_accounts", "public_handle", "TEXT");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS marketplace_seller_accounts_public_handle_uidx
      ON marketplace_seller_accounts(public_handle)
      WHERE public_handle IS NOT NULL AND TRIM(public_handle) != '';
  `);
  const rows = db
    .prepare(
      `SELECT id FROM marketplace_seller_accounts
       WHERE public_handle IS NULL OR TRIM(public_handle) = ''`
    )
    .all() as Array<{ id: string }>;
  const used = new Set(
    (
      db
        .prepare(
          `SELECT public_handle AS h FROM marketplace_seller_accounts
           WHERE public_handle IS NOT NULL AND TRIM(public_handle) != ''`
        )
        .all() as Array<{ h: string }>
    ).map((r) => r.h)
  );
  const insert = db.prepare(
    columnExists(db, "marketplace_seller_accounts", "updated_at")
      ? `UPDATE marketplace_seller_accounts SET public_handle=?, updated_at=datetime('now') WHERE id=?`
      : `UPDATE marketplace_seller_accounts SET public_handle=? WHERE id=?`
  );
  for (const row of rows) {
    let handle = "";
    for (let i = 0; i < 8; i++) {
      handle = allocateSellerPublicHandleCandidate();
      if (!used.has(handle)) break;
    }
    if (!handle || used.has(handle)) {
      handle = `s_${row.id.replace(/-/g, "").slice(0, 12)}`;
    }
    used.add(handle);
    insert.run(handle, row.id);
  }
}

function allocateSellerPublicHandleCandidate(): string {
  // Opaque short id: s_ + 10 lowercase base36 chars from crypto.
  const bytes = randomBytes(10);
  let n = "";
  for (const b of bytes) n += (b % 36).toString(36);
  return `s_${n.slice(0, 10)}`;
}

/** Paid Marketplace commerce: USD orders, seller payouts, ToS, chargeback bans. */
function ensureMarketplaceCommerceSchema(db: CoreDatabase): void {
  addCol(db, "marketplace_listings", "price_cents", "INTEGER NOT NULL DEFAULT 0");
  addCol(db, "marketplace_listings", "currency", "TEXT NOT NULL DEFAULT 'usd'");
  addCol(db, "marketplace_listings", "seller_kind", "TEXT NOT NULL DEFAULT 'user'");
  addCol(db, "marketplace_listings", "catalog_entry_id", "TEXT");

  db.exec(`
    CREATE TABLE IF NOT EXISTS marketplace_seller_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      stripe_connect_account_id TEXT,
      paypal_merchant_id TEXT,
      metamask_address TEXT,
      payout_preference TEXT,
      onboarding_status TEXT NOT NULL DEFAULT 'pending',
      tos_accepted_version TEXT,
      tos_accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_seller_accounts_user_idx
      ON marketplace_seller_accounts(user_id);

    CREATE TABLE IF NOT EXISTS marketplace_orders (
      id TEXT PRIMARY KEY,
      listing_id TEXT REFERENCES marketplace_listings(id),
      catalog_entry_id TEXT,
      buyer_user_id TEXT NOT NULL REFERENCES users(id),
      buyer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
      seller_user_id TEXT REFERENCES users(id),
      seller_kind TEXT NOT NULL DEFAULT 'official',
      amount_cents INTEGER NOT NULL,
      platform_fee_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'usd',
      provider TEXT NOT NULL,
      provider_ref TEXT,
      crypto_tx_hash TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      delivered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_orders_buyer_idx
      ON marketplace_orders(buyer_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS marketplace_orders_status_idx
      ON marketplace_orders(status, updated_at);
    CREATE INDEX IF NOT EXISTS marketplace_orders_provider_ref_idx
      ON marketplace_orders(provider, provider_ref);
    CREATE INDEX IF NOT EXISTS marketplace_orders_catalog_idx
      ON marketplace_orders(catalog_entry_id, buyer_user_id, status);

    CREATE TABLE IF NOT EXISTS marketplace_tos_acceptances (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      tos_version TEXT NOT NULL,
      accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, tos_version)
    );

    CREATE TABLE IF NOT EXISTS marketplace_bans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      reason TEXT NOT NULL,
      order_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_bans_user_idx ON marketplace_bans(user_id);

    CREATE TABLE IF NOT EXISTS marketplace_official_catalog (
      entry_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      version TEXT,
      author TEXT,
      kind TEXT,
      install_type TEXT NOT NULL,
      tags_json TEXT,
      bundle_path TEXT,
      plugin_repo TEXT,
      plugin_ref TEXT,
      plugin_digest TEXT,
      preview_path TEXT,
      price_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'usd',
      listing_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  addCol(db, "marketplace_official_catalog", "plugin_digest", "TEXT");
  // Official publisher trust UX (#309); default verified for curated Official rows.
  addCol(db, "marketplace_official_catalog", "verified_publisher", "INTEGER NOT NULL DEFAULT 1");
  // Community verified seller (#311); default unverified until an admin opts in.
  addCol(db, "marketplace_seller_accounts", "verified_seller", "INTEGER NOT NULL DEFAULT 0");
  // Admin revoke/freeze for earned Community tiers (#313).
  addCol(db, "marketplace_seller_accounts", "verified_frozen", "INTEGER NOT NULL DEFAULT 0");
}

/**
 * Seller dashboard + public browse hit marketplace_listings by seller_user_id.
 * Duplicate catalog claims from GET /my/listings used to multiply rows and
 * stall the event loop (Cloudflare HTML 502).
 */
function ensureMarketplaceListingIndexes(db: CoreDatabase): void {
  if (!tableExists(db, "marketplace_listings")) return;
  addCol(db, "marketplace_listings", "status", "TEXT NOT NULL DEFAULT 'active'");
  addCol(db, "marketplace_listings", "visibility", "TEXT NOT NULL DEFAULT 'public'");
  if (columnExists(db, "marketplace_listings", "created_at")) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS marketplace_listings_seller_status_idx
        ON marketplace_listings(seller_user_id, status, created_at DESC);
    `);
  } else {
    db.exec(`
      CREATE INDEX IF NOT EXISTS marketplace_listings_seller_status_idx
        ON marketplace_listings(seller_user_id, status);
    `);
  }
  if (!columnExists(db, "marketplace_listings", "catalog_entry_id")) return;
  db.exec(`
    DELETE FROM marketplace_listings
    WHERE catalog_entry_id IS NOT NULL
      AND status != 'archived'
      AND rowid NOT IN (
        SELECT MIN(rowid)
        FROM marketplace_listings
        WHERE catalog_entry_id IS NOT NULL AND status != 'archived'
        GROUP BY seller_user_id, catalog_entry_id
      );
    CREATE UNIQUE INDEX IF NOT EXISTS marketplace_listings_seller_catalog_uidx
      ON marketplace_listings(seller_user_id, catalog_entry_id)
      WHERE catalog_entry_id IS NOT NULL AND status != 'archived';
  `);
}

/**
 * verified_seller / verified_frozen were appended to migration 11 after some
 * Cloud DBs had already recorded that version. Listings SQL then 500'd with
 * "no such column: sa.verified_frozen".
 */
function ensureMarketplaceSellerVerifiedColumns(db: CoreDatabase): void {
  if (!tableExists(db, "marketplace_seller_accounts")) return;
  addCol(db, "marketplace_seller_accounts", "verified_seller", "INTEGER NOT NULL DEFAULT 0");
  addCol(db, "marketplace_seller_accounts", "verified_frozen", "INTEGER NOT NULL DEFAULT 0");
}

/** Seller-only Cloud accounts: listing tenant without workspace membership (#709). */
function ensureMarketplaceSellerListingTenantColumn(db: CoreDatabase): void {
  if (!tableExists(db, "marketplace_seller_accounts")) return;
  addCol(db, "marketplace_seller_accounts", "listing_tenant_id", "TEXT REFERENCES tenants(id)");
}

/** Guest Local Buy (#584): session-keyed delivery, no Cloud user required. */
export const MARKETPLACE_GUEST_USER_ID = "marketplace-guest";
export const MARKETPLACE_GUEST_TENANT_ID = "marketplace-guest";

function ensureMarketplaceGuestDeliveryGrants(db: CoreDatabase): void {
  if (tableExists(db, "users")) {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, email, display_name)
       VALUES (?, 'marketplace-guest@godmode.software', 'Marketplace guest')`
    ).run(MARKETPLACE_GUEST_USER_ID);
  }
  if (tableExists(db, "tenants") && tableExists(db, "users")) {
    addCol(db, "tenants", "slug", "TEXT");
    db.prepare(
      `INSERT OR IGNORE INTO tenants (id, name, slug, owner_user_id)
       VALUES (?, 'Marketplace guest', 'marketplace-guest', ?)`
    ).run(MARKETPLACE_GUEST_TENANT_ID, MARKETPLACE_GUEST_USER_ID);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS marketplace_delivery_grants (
      id TEXT PRIMARY KEY,
      stripe_session_id TEXT NOT NULL UNIQUE,
      order_id TEXT,
      listing_id TEXT,
      catalog_entry_id TEXT,
      buyer_email TEXT,
      delivery_kind TEXT NOT NULL DEFAULT 'plugin',
      status TEXT NOT NULL DEFAULT 'pending',
      delivery_claim_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS marketplace_delivery_grants_listing_idx
      ON marketplace_delivery_grants(listing_id, status);
    CREATE INDEX IF NOT EXISTS marketplace_delivery_grants_catalog_idx
      ON marketplace_delivery_grants(catalog_entry_id, status);
  `);
}

/** Cap Local recover installs per Checkout session (#734). */
function ensureMarketplaceDeliveryClaimCount(db: CoreDatabase): void {
  if (!tableExists(db, "marketplace_delivery_grants")) return;
  addCol(db, "marketplace_delivery_grants", "delivery_claim_count", "INTEGER NOT NULL DEFAULT 0");
  // Existing delivered grants already used the original return slot; leave one reclaim.
  db.prepare(
    `UPDATE marketplace_delivery_grants
     SET delivery_claim_count=1
     WHERE status='delivered' AND COALESCE(delivery_claim_count, 0)=0`
  ).run();
}

function ensureAuthSecurityMigration(db: CoreDatabase): void {
  addCol(db, "users", "email_verified_at", "TEXT");
  ensureAuthSecuritySchema(db);
}

/**
 * Idempotent migration: a share grant on a federated resource can carry the
 * owner's federation bridge URL + token so the grantee's Bridge can proxy SC
 * operations to the owner's Bridge (remote connection).
 */
/** Idempotent migration: mixed human+agent conversation members and agent senders. */
function ensureDmAgentColumns(db: CoreDatabase): void {
  if (!tableExists(db, "dm_conversation_members") || !tableExists(db, "dm_messages")) {
    return;
  }
  addCol(db, "dm_conversation_members", "member_kind", "TEXT NOT NULL DEFAULT 'user'");
  addCol(db, "dm_conversation_members", "agent_id", "TEXT");
  addCol(db, "dm_conversation_members", "agent_tenant_id", "TEXT");
  addCol(db, "dm_messages", "sender_kind", "TEXT NOT NULL DEFAULT 'user'");
  addCol(db, "dm_messages", "sender_agent_id", "TEXT");
  addCol(db, "dm_messages", "sender_agent_tenant_id", "TEXT");
}

/**
 * Idempotent migration: older databases defined `dm_conversation_members.user_id`
 * with a `REFERENCES users(id)` foreign key. Agent members are stored with a
 * synthetic `agent:<id>` user_id that can never satisfy that constraint, so
 * adding an agent to a group failed with "FOREIGN KEY constraint failed".
 * Rebuild the table without the user_id FK (keeping the conversation FK).
 */
function ensureDmMembersAgentFkFix(db: CoreDatabase): void {
  if (!tableExists(db, "dm_conversation_members")) return;
  const fks = db
    .prepare("PRAGMA foreign_key_list(dm_conversation_members)")
    .all() as Array<{ table: string }>;
  if (!fks.some((f) => f.table === "users")) return;

  db.exec(`
      DROP TABLE IF EXISTS dm_conversation_members_new;
      CREATE TABLE dm_conversation_members_new (
        conversation_id TEXT NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member'
          CHECK (role IN ('owner', 'admin', 'moderator', 'member', 'visitor')),
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_read_at TEXT,
        last_read_message_id TEXT,
        member_kind TEXT NOT NULL DEFAULT 'user',
        agent_id TEXT,
        agent_tenant_id TEXT,
        PRIMARY KEY (conversation_id, user_id)
      );
      INSERT INTO dm_conversation_members_new
        (conversation_id, user_id, role, joined_at, last_read_at,
         last_read_message_id, member_kind, agent_id, agent_tenant_id)
      SELECT conversation_id, user_id, role, joined_at, last_read_at,
         last_read_message_id, member_kind, agent_id, agent_tenant_id
      FROM dm_conversation_members;
      DROP TABLE dm_conversation_members;
      ALTER TABLE dm_conversation_members_new RENAME TO dm_conversation_members;
      CREATE INDEX IF NOT EXISTS dm_conversation_members_user_idx
        ON dm_conversation_members(user_id, conversation_id);
  `);
}

/**
 * Internal wiki slugs are unique per tenant; external slugs stay globally unique.
 */
function ensureWikiPerTenantSlugIndexes(db: CoreDatabase): void {
  const migrated = db
    .prepare(
      `SELECT 1 FROM sqlite_master WHERE type='index' AND name='wiki_pages_tenant_visibility_slug_idx'`
    )
    .get();
  if (migrated) return;

  db.exec(`
      DROP TABLE IF EXISTS wiki_pages__migrated;
      CREATE TABLE wiki_pages__migrated (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      space TEXT,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      body_markdown TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'internal'
        CHECK (visibility IN ('internal', 'external')),
      author_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO wiki_pages__migrated
      SELECT id, tenant_id, space, slug, title, body_markdown, visibility, author_user_id, created_at, updated_at
      FROM wiki_pages;
    DROP TABLE wiki_pages;
    ALTER TABLE wiki_pages__migrated RENAME TO wiki_pages;
    CREATE INDEX IF NOT EXISTS wiki_pages_scope_idx
      ON wiki_pages(tenant_id, visibility, updated_at DESC);
    CREATE UNIQUE INDEX wiki_pages_tenant_visibility_slug_idx
      ON wiki_pages(tenant_id, visibility, slug);
      CREATE UNIQUE INDEX wiki_pages_external_slug_idx
        ON wiki_pages(slug) WHERE visibility = 'external';
  `);
}

/** Wiki hybrid RAG (FTS + embeddings) and staged synthesize proposals. */
function ensureWikiSearchAndProposals(db: CoreDatabase): void {
  addCol(db, "wiki_pages", "embedding", "BLOB");
  addCol(db, "wiki_pages", "embedding_dim", "INTEGER");

  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS wiki_pages_fts USING fts5(
      page_id UNINDEXED,
      title,
      body
    );

    CREATE TABLE IF NOT EXISTS wiki_page_proposals (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('create', 'update')),
      space TEXT,
      slug TEXT,
      title TEXT NOT NULL,
      body_markdown TEXT NOT NULL DEFAULT '',
      target_page_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
      reason TEXT,
      source TEXT NOT NULL DEFAULT 'synthesize',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS wiki_page_proposals_status_idx
      ON wiki_page_proposals(tenant_id, status, created_at DESC);
  `);
}

function ensureShareGrantFederationColumns(db: CoreDatabase): void {
  addCol(db, "share_grants", "bridge_url", "TEXT");
  addCol(db, "share_grants", "federation_token", "TEXT");
  addCol(db, "share_grants", "grantee_email", "TEXT");
  addCol(db, "share_grants", "grantee_peer_connection_id", "TEXT");
  addCol(db, "share_grants", "expires_at", "TEXT");
}

/** OSS v2: catalog installs, peer federation, support routing, onboarding. */
function ensureOssPlatformV2Tables(db: CoreDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_sources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS catalog_sources_user_idx ON catalog_sources(user_id);

    CREATE TABLE IF NOT EXISTS catalog_installs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      entry_id TEXT NOT NULL,
      entry_title TEXT NOT NULL,
      install_type TEXT NOT NULL,
      source_catalog TEXT,
      installed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS catalog_installs_tenant_idx ON catalog_installs(tenant_id, installed_at DESC);

    CREATE TABLE IF NOT EXISTS tenant_plugins (
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      plugin_id TEXT NOT NULL,
      version TEXT NOT NULL,
      installed_at TEXT NOT NULL DEFAULT (datetime('now')),
      plugin_root TEXT,
      state TEXT NOT NULL DEFAULT 'active',
      desired_state TEXT NOT NULL DEFAULT 'active',
      last_error TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (tenant_id, plugin_id)
    );
    CREATE INDEX IF NOT EXISTS tenant_plugins_tenant_idx
      ON tenant_plugins(tenant_id, installed_at);

    CREATE TABLE IF NOT EXISTS peer_connections (
      id TEXT PRIMARY KEY,
      local_user_id TEXT NOT NULL,
      remote_bridge_url TEXT NOT NULL,
      remote_user_id TEXT,
      remote_display_name TEXT,
      remote_email TEXT,
      tailscale_node_id TEXT,
      tailscale_dns_name TEXT,
      federation_token TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      last_health_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS peer_connections_user_idx ON peer_connections(local_user_id);

    CREATE TABLE IF NOT EXISTS federated_share_invites (
      id TEXT PRIMARY KEY,
      owner_tenant_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      resource_kind TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      invitee_email TEXT NOT NULL,
      invite_token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TEXT,
      accepted_peer_connection_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS federated_share_invites_token_idx ON federated_share_invites(invite_token);
  `);

  if (tableExists(db, "support_tickets")) {
    addCol(
      db,
      "support_tickets",
      "target_kind",
      "TEXT NOT NULL DEFAULT 'resource_owner'"
    );
    addCol(db, "support_tickets", "shared_grant_id", "TEXT");
    addCol(db, "support_tickets", "owner_user_id", "TEXT");
  }
}

/** Installation-scoped release discovery, durable state, history, and snapshots. */
function ensureReleaseFlowTables(db: CoreDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS releases (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      channel TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      artifact_url TEXT NOT NULL,
      artifact_sha256 TEXT NOT NULL,
      published_at TEXT NOT NULL,
      discovered_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS installation_update_state (
      id TEXT PRIMARY KEY CHECK (id='installation'),
      installation_uuid TEXT NOT NULL,
      current_version TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'stable',
      auto_check INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'idle',
      available_release_id TEXT,
      downloaded_path TEXT,
      skipped_version TEXT,
      deferred_until TEXT,
      manifest_url TEXT,
      manifest_etag TEXT,
      last_checked_at TEXT,
      last_error TEXT,
      poll_min_ms INTEGER NOT NULL DEFAULT 14400000,
      poll_max_ms INTEGER NOT NULL DEFAULT 28800000,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS installation_update_history (
      id TEXT PRIMARY KEY,
      release_id TEXT,
      from_version TEXT NOT NULL,
      to_version TEXT,
      action TEXT NOT NULL,
      actor_id TEXT,
      detail_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS release_notification_receipts (
      release_id TEXT NOT NULL,
      recipient_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (release_id, recipient_id)
    );
    CREATE TABLE IF NOT EXISTS release_snapshots (
      id TEXT PRIMARY KEY,
      release_id TEXT,
      location TEXT NOT NULL,
      status TEXT NOT NULL,
      lock_json TEXT NOT NULL,
      diagnostics_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS release_application_attempts (
      id TEXT PRIMARY KEY,
      release_id TEXT NOT NULL,
      snapshot_id TEXT,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      actor_id TEXT,
      supervisor_attempt_id TEXT,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS release_rollback_evidence (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL,
      prior_version TEXT NOT NULL,
      prior_image_digest TEXT,
      snapshot_id TEXT,
      restored INTEGER NOT NULL DEFAULT 0,
      evidence_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  addCol(
    db,
    "installation_update_state",
    "auto_check",
    "INTEGER NOT NULL DEFAULT 1"
  );
  const releaseChannel =
    process.env.UPDATE_CHANNEL === "nightly" ? "nightly" : "stable";
  const defaultManifestUrl =
    releaseChannel === "nightly"
      ? "https://github.com/ReBoticsAI/GodMode/releases/download/nightly/release-manifest.json"
      : "https://github.com/ReBoticsAI/GodMode/releases/latest/download/release-manifest.json";
  db.prepare(
    `INSERT OR IGNORE INTO installation_update_state
      (id, installation_uuid, current_version, channel, manifest_url,
       poll_min_ms, poll_max_ms)
     VALUES ('installation', ?, ?, ?, ?, ?, ?)`
  ).run(
    uuidv4(),
    process.env.GODMODE_VERSION ?? "0.1.0",
    releaseChannel,
    process.env.UPDATE_MANIFEST_URL ?? defaultManifestUrl,
    Number(process.env.UPDATE_POLL_MIN_MS ?? 14_400_000),
    Number(process.env.UPDATE_POLL_MAX_MS ?? 28_800_000)
  );
}

/** Host Cloud DB (identity, tenants, billing, marketplace, releases). */
export function getCloudDb(): CoreDatabase {
  if (!coreDbSingleton) return initCoreDb();
  return coreDbSingleton;
}

export function getPlatformMeta(db: CoreDatabase, key: string): string | null {
  const row = db
    .prepare("SELECT value FROM platform_meta WHERE key=?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setPlatformMeta(
  db: CoreDatabase,
  key: string,
  value: string
): void {
  db.prepare(
    `INSERT INTO platform_meta (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`
  ).run(key, value);
}

export function getOperatorTenantId(db: CoreDatabase): string | null {
  const row = db
    .prepare("SELECT id FROM tenants WHERE is_operator=1 LIMIT 1")
    .get() as { id: string } | undefined;
  return row?.id ?? null;
}

/** All tenant ids known to the platform (operator first). Used by background workers. */
export function listAllTenantIds(db: CoreDatabase): string[] {
  return (
    db
      .prepare("SELECT id FROM tenants ORDER BY is_operator DESC, created_at ASC")
      .all() as Array<{ id: string }>
  ).map((r) => r.id);
}

export type BridgeConnectionMode = "local" | "remote";

export interface CoreBridgeConnection {
  id: string;
  owner_tenant_id: string;
  owner_user_id: string;
  label: string;
  mode: BridgeConnectionMode;
  remote_bridge_url: string | null;
  remote_bridge_token: string | null;
  status: string;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreSharedChatSession {
  id: string;
  chat_id: string;
  home_tenant_id: string;
  agent_id: string;
  created_by_user_id: string;
  created_at: string;
}

export type DmConversationKind = "direct" | "group" | "public";
export type DmMemberRole =
  | "owner"
  | "admin"
  | "moderator"
  | "member"
  | "visitor";
export type DmMemberKind = "user" | "agent";
export type DmSenderKind = "user" | "agent";
export type DmAttachmentKind = "image" | "file" | "resource_ref";

export interface CoreDmConversation {
  id: string;
  kind: DmConversationKind;
  title: string | null;
  /** Public lobby slug (general, dev, …). Null for DMs/groups. */
  slug?: string | null;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  last_message_preview: string | null;
}

export interface CoreDmConversationMember {
  conversation_id: string;
  user_id: string;
  role: DmMemberRole;
  joined_at: string;
  last_read_at: string | null;
  last_read_message_id: string | null;
  member_kind?: DmMemberKind;
  agent_id?: string | null;
  agent_tenant_id?: string | null;
}

export interface CoreDmMessage {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  body_text: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  sender_kind?: DmSenderKind;
  sender_agent_id?: string | null;
  sender_agent_tenant_id?: string | null;
}

export interface CoreDmBlob {
  id: string;
  owner_user_id: string;
  filename: string;
  mime: string;
  size: number;
  path: string;
  created_at: string;
}

export interface CoreDmMessageAttachment {
  id: string;
  message_id: string;
  kind: DmAttachmentKind;
  blob_id: string | null;
  resource_kind: string | null;
  resource_id: string | null;
  label: string | null;
  href: string | null;
  mime: string | null;
  size: number | null;
  created_at: string;
}

export type NotificationRecipientKind = "user" | "agent";

export interface CoreNotification {
  id: string;
  recipient_kind: NotificationRecipientKind;
  recipient_id: string;
  recipient_tenant_id: string | null;
  category: string;
  title: string;
  body: string | null;
  link: string | null;
  resource_kind: string | null;
  resource_id: string | null;
  read_at: string | null;
  created_at: string;
}

export type EventActorKind = "user" | "agent" | "system";

export interface CoreEvent {
  id: string;
  type: string;
  actor_kind: EventActorKind;
  actor_id: string | null;
  tenant_id: string | null;
  payload_json: string | null;
  created_at: string;
}

export type HookOwnerKind = "user" | "agent";
export type HookTriggerKind = "event" | "schedule";
export type HookActionKind =
  | "notify"
  | "run_agent"
  | "run_workflow"
  | "send_message"
  | "webhook"
  | "gate";

export interface CoreHook {
  id: string;
  owner_kind: HookOwnerKind;
  owner_id: string;
  owner_tenant_id: string | null;
  name: string;
  enabled: number;
  trigger_kind: HookTriggerKind;
  event_type: string | null;
  schedule_cron: string | null;
  condition_json: string | null;
  action_kind: HookActionKind;
  action_config_json: string | null;
  rate_limit_per_hour: number | null;
  require_approval: number;
  created_at: string;
  updated_at: string;
  last_fired_at: string | null;
}

export type HookRunStatus = "success" | "error" | "skipped" | "pending_approval";

export interface CoreHookRun {
  id: string;
  hook_id: string;
  event_id: string | null;
  status: HookRunStatus;
  detail: string | null;
  result_json: string | null;
  created_at: string;
}

export type SupportRequesterKind = "user" | "agent";
export type SupportTicketStatus = "open" | "in_progress" | "resolved" | "closed";
export type SupportAuthorKind = "user" | "agent" | "admin";

export interface CoreSupportTicket {
  id: string;
  requester_kind: SupportRequesterKind;
  requester_id: string;
  requester_tenant_id: string | null;
  subject: string;
  body: string;
  category: string | null;
  status: SupportTicketStatus;
  priority: string | null;
  target_kind?: string | null;
  shared_grant_id?: string | null;
  owner_user_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreSupportMessage {
  id: string;
  ticket_id: string;
  author_kind: SupportAuthorKind;
  author_id: string;
  body: string;
  created_at: string;
}

export type WikiVisibility = "internal" | "external";

export interface CoreWikiPage {
  id: string;
  tenant_id: string;
  space: string | null;
  slug: string;
  title: string;
  body_markdown: string;
  visibility: WikiVisibility;
  author_user_id: string;
  created_at: string;
  updated_at: string;
}

export interface CoreWikiRevision {
  id: string;
  page_id: string;
  title: string;
  body_markdown: string;
  author_user_id: string;
  created_at: string;
}

/**
 * Register a chat as a collaborative "shared session". The chat keeps living in
 * the initiator's tenant DB (`homeTenantId`); other participants route their
 * reads/writes to that home DB. Idempotent on `chat_id` — re-sharing an already
 * shared chat returns the existing session unchanged.
 */
export function createSharedChatSession(
  db: CoreDatabase,
  opts: {
    id: string;
    chatId: string;
    homeTenantId: string;
    agentId: string;
    createdByUserId: string;
  }
): CoreSharedChatSession {
  const existing = getSharedChatSession(db, opts.chatId);
  if (existing) return existing;
  db.prepare(
    `INSERT INTO shared_chat_sessions
       (id, chat_id, home_tenant_id, agent_id, created_by_user_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run(opts.id, opts.chatId, opts.homeTenantId, opts.agentId, opts.createdByUserId);
  return getSharedChatSession(db, opts.chatId)!;
}

/** Resolve a chat's shared-session registry row (its home tenant), if any. */
export function getSharedChatSession(
  db: CoreDatabase,
  chatId: string
): CoreSharedChatSession | null {
  return (
    (db
      .prepare(`SELECT * FROM shared_chat_sessions WHERE chat_id = ?`)
      .get(chatId) as CoreSharedChatSession | undefined) ?? null
  );
}

/** Shared sessions visible to a user via home-tenant membership or agent share grant. */
export function listSharedChatSessionsForUser(
  db: CoreDatabase,
  userId: string
): CoreSharedChatSession[] {
  return db
    .prepare(
      `SELECT DISTINCT s.*
       FROM shared_chat_sessions s
       LEFT JOIN tenant_memberships m
         ON m.tenant_id = s.home_tenant_id AND m.user_id = ?
       LEFT JOIN share_grants g
         ON g.resource_kind = 'agent'
        AND g.resource_id = s.agent_id
        AND (g.grantee_user_id = ? OR g.grantee_tenant_id IN (
          SELECT tenant_id FROM tenant_memberships WHERE user_id = ?
        ))
       WHERE m.user_id IS NOT NULL OR g.id IS NOT NULL OR s.created_by_user_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(userId, userId, userId, userId) as CoreSharedChatSession[];
}

export function listBridgeConnectionsForTenant(
  db: CoreDatabase,
  ownerTenantId: string
): CoreBridgeConnection[] {
  return db
    .prepare(
      `SELECT * FROM bridge_connections
       WHERE owner_tenant_id=?
       ORDER BY mode ASC, created_at ASC`
    )
    .all(ownerTenantId) as CoreBridgeConnection[];
}

export function getBridgeConnection(
  db: CoreDatabase,
  connectionId: string
): CoreBridgeConnection | null {
  return (
    (db
      .prepare(`SELECT * FROM bridge_connections WHERE id=?`)
      .get(connectionId) as CoreBridgeConnection | undefined) ?? null
  );
}

export function getLocalBridgeConnection(
  db: CoreDatabase,
  ownerTenantId: string
): CoreBridgeConnection | null {
  return (
    (db
      .prepare(
        `SELECT * FROM bridge_connections
         WHERE owner_tenant_id=? AND mode='local'
         ORDER BY created_at ASC LIMIT 1`
      )
      .get(ownerTenantId) as CoreBridgeConnection | undefined) ?? null
  );
}

export function createBridgeConnection(
  db: CoreDatabase,
  opts: {
    id: string;
    ownerTenantId: string;
    ownerUserId: string;
    label: string;
    mode: BridgeConnectionMode;
    remoteBridgeUrl?: string | null;
    remoteBridgeToken?: string | null;
    status?: string;
  }
): CoreBridgeConnection {
  db.prepare(
    `INSERT INTO bridge_connections
       (id, owner_tenant_id, owner_user_id, label, mode,
        remote_bridge_url, remote_bridge_token, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    opts.id,
    opts.ownerTenantId,
    opts.ownerUserId,
    opts.label,
    opts.mode,
    opts.remoteBridgeUrl ?? null,
    opts.remoteBridgeToken ?? null,
    opts.status ?? "online"
  );
  return getBridgeConnection(db, opts.id)!;
}

/** Idempotent: one local connection per operator tenant at boot. */
export function ensureLocalBridgeConnection(
  db: CoreDatabase,
  opts: { ownerTenantId: string; ownerUserId: string; label?: string }
): CoreBridgeConnection {
  const existing = getLocalBridgeConnection(db, opts.ownerTenantId);
  if (existing) return existing;
  return createBridgeConnection(db, {
    id: uuidv4(),
    ownerTenantId: opts.ownerTenantId,
    ownerUserId: opts.ownerUserId,
    label: opts.label ?? "Local connector",
    mode: "local",
    status: "online",
  });
}

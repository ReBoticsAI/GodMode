# Inference Router

Marketing name: **Inference Router**. Internal: `inference-router`, GodMode/User Auto planes, roster, quota ledger.

## Purpose

Multi-provider Inference **supply**: probe catalogs, enrich with models.dev, sync roster, enforce quotas, pick/failover models for `godmode/auto` and `user/auto`.

## Planes

| Plane | Keys | Who |
|-------|------|-----|
| GodMode Inference Auto | Admin / platform supply | Onboarding and admins |
| User Inference Auto | Vault Free/Paid | User after handoff |

## Flow

```mermaid
flowchart TB
  Probe[Provider_probe]
  Catalog[Models_catalog]
  Roster[Roster_sync]
  Quota[Quota_ledger]
  Pick[Rank_and_pick]
  Probe --> Catalog --> Roster --> Quota --> Pick
```

## Key paths

- `apps/bridge/src/services/inference-router/*`
- `apps/bridge/src/routes/godmode-inference.ts`

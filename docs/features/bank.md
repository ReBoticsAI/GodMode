---
slug: bank
title: "Bank"
section: "Productivity"
location: "Directory → Bank (ledger)"
summary: "Ledger across connected wallets and accounts. Connect holdings under Vault."
---
# Bank

![Bank screen in GodMode](/features/bank.png)

Architecture: `docs/architecture/index.md`. Naming: `docs/NAMING.md`.

Bank shows the **ledger** across connected wallets and accounts. Deeper bookkeeping-style accounting is on the roadmap. Open it from Directory (not a standalone chrome route).

Connect and manage wallets and accounts under **Vault → Wallets & Accounts**. An agent's scoped secrets open from that agent's context. Live crypto (Moralis) and PayPal business balance credentials live on the same Vault tab.

Legacy `/bank?tab=wallets` and `/bank?tab=accounts` redirect to `/vault?tab=wallets`.

## Where to open

**Directory → Bank** on your personal plane. Legacy `/bank` and tab deep links redirect via Vault where noted above.

import { beforeEach, describe, expect, it } from "vitest";
import {
  isRosterEntryWithinQuota,
  recordQuotaAttempt,
  resetQuotaLedgerForTests,
} from "../quota-ledger.js";
import type { RosterEntry } from "../types.js";

const entry: RosterEntry = {
  id: "tpm-row",
  provider: "groq",
  model: "x",
  band: "chat",
  costPer1kIn: 0,
  costPer1kOut: 0,
  caps: { tpm: 1000 },
  capabilities: [],
};

describe("quota ledger TPM", () => {
  beforeEach(() => {
    resetQuotaLedgerForTests();
  });

  it("filters rows when minute token window exceeds caps.tpm", () => {
    expect(isRosterEntryWithinQuota(entry)).toBe(true);
    recordQuotaAttempt("groq", { tokens: 600 });
    recordQuotaAttempt("groq", { tokens: 500 });
    expect(isRosterEntryWithinQuota(entry)).toBe(false);
  });
});

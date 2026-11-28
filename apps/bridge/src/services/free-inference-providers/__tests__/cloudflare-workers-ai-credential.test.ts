import { describe, expect, it, afterEach } from "vitest";
import {
  parseCloudflareWorkersAiCredential,
  resolveCloudflareWorkersAiAccountId,
  supplyBaseUrlForProvider,
} from "../../godmode-inference-supply.js";

describe("Cloudflare Workers AI credential", () => {
  const prevAccount = process.env.CLOUDFLARE_ACCOUNT_ID;

  afterEach(() => {
    if (prevAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = prevAccount;
  });

  it("parses accountId:apiToken and accountId|apiToken", () => {
    expect(
      parseCloudflareWorkersAiCredential(
        "0123456789abcdef0123456789abcdef:cf_token_xyz"
      )
    ).toEqual({
      accountId: "0123456789abcdef0123456789abcdef",
      apiToken: "cf_token_xyz",
    });
    expect(
      parseCloudflareWorkersAiCredential(
        "ABCDEF0123456789ABCDEF0123456789|tok"
      )
    ).toEqual({
      accountId: "abcdef0123456789abcdef0123456789",
      apiToken: "tok",
    });
  });

  it("treats bare values as token-only", () => {
    expect(parseCloudflareWorkersAiCredential("cfatok_only")).toEqual({
      accountId: null,
      apiToken: "cfatok_only",
    });
  });

  it("reads CLOUDFLARE_ACCOUNT_ID for token-only bag values", () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    expect(resolveCloudflareWorkersAiAccountId()).toBe(
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    );
  });

  it("builds Workers AI OpenAI-compatible base URL when account id is known", () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    expect(supplyBaseUrlForProvider("cloudflare")).toBe(
      "https://api.cloudflare.com/client/v4/accounts/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/ai/v1"
    );
  });
});

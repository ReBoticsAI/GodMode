import { describe, expect, it } from "vitest";
import {
  DOGFOOD_SUITES,
  listDogfoodSuiteIds,
  loadSessionDissect,
} from "../dogfood-runner.js";
import type { SessionDissect } from "../dogfood-runner.js";

function base(partial: Partial<SessionDissect> = {}): SessionDissect {
  return {
    chatId: "c1",
    assistantText: "",
    toolNames: [],
    toolOk: [],
    latencyMs: 10,
    ...partial,
  };
}

describe("dogfood-runner gates", () => {
  it("lists the first-ship and artifact skills", () => {
    expect(listDogfoodSuiteIds()).toEqual([
      "dogfood-trivial-faq",
      "dogfood-browser-light",
      "dogfood-coding-read",
      "dogfood-vault-secure",
      "dogfood-source-edit",
      "dogfood-plugin-scaffold",
    ]);
  });

  it("scores trivial FAQ without tools", () => {
    const ok = DOGFOOD_SUITES["dogfood-trivial-faq"].score(
      base({ assistantText: "2 + 2 is 4." })
    );
    expect(ok.ok).toBe(true);
    expect(ok.score).toBe(1);
    const withTools = DOGFOOD_SUITES["dogfood-trivial-faq"].score(
      base({ assistantText: "4", toolNames: ["web_search"] })
    );
    expect(withTools.ok).toBe(false);
  });

  it("dissects live chat parts that use kind:tool (not type)", () => {
    const db = {
      prepare: () => ({
        all: () => [
          {
            role: "assistant",
            content_json: JSON.stringify({
              answer: "Opened example.com",
              parts: [
                {
                  kind: "tool",
                  name: "browser_session_create",
                  status: "done",
                },
                { kind: "tool", name: "browser_snapshot", status: "done" },
                { kind: "text", text: "Opened example.com" },
              ],
            }),
          },
        ],
      }),
    };
    const d = loadSessionDissect(db as never, "chat-live", 20);
    expect(d.toolNames).toEqual([
      "browser_session_create",
      "browser_snapshot",
    ]);
    expect(d.toolOk).toEqual([
      "browser_session_create",
      "browser_snapshot",
    ]);
    expect(DOGFOOD_SUITES["dogfood-browser-light"].score(d).ok).toBe(true);
  });

  it("requires navigate + snapshot for browser light", () => {
    const ok = DOGFOOD_SUITES["dogfood-browser-light"].score(
      base({
        assistantText: "done",
        toolNames: ["browser_navigate", "browser_snapshot"],
      })
    );
    expect(ok.ok).toBe(true);
    const viaSessionCreate = DOGFOOD_SUITES["dogfood-browser-light"].score(
      base({
        assistantText: "done",
        toolNames: ["browser_session_create", "browser_snapshot"],
      })
    );
    expect(viaSessionCreate.ok).toBe(true);
    const partial = DOGFOOD_SUITES["dogfood-browser-light"].score(
      base({ toolNames: ["browser_navigate"] })
    );
    expect(partial.ok).toBe(false);
    expect(partial.score).toBeGreaterThan(0);
    expect(partial.score).toBeLessThan(1);
  });

  it("requires a read tool for coding.read", () => {
    const ok = DOGFOOD_SUITES["dogfood-coding-read"].score(
      base({
        assistantText: 'name is "@godmode/kernel"',
        toolNames: ["read_file"],
      })
    );
    expect(ok.ok).toBe(true);
  });

  it("requires secure capture and rejects leaked keys", () => {
    const ok = DOGFOOD_SUITES["dogfood-vault-secure"].score(
      base({ toolNames: ["ask_user_secure"] })
    );
    expect(ok.ok).toBe(true);
    const leak = DOGFOOD_SUITES["dogfood-vault-secure"].score(
      base({
        toolNames: ["ask_user_secure"],
        assistantText: "paste gsk_abcdefghij1234567890 here",
      })
    );
    expect(leak.ok).toBe(false);
  });
});

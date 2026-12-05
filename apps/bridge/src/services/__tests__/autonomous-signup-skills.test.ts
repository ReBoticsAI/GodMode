import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const skillsRoot = join(
  process.cwd(),
  "apps/bridge/data/ai/skills-bootstrap"
);

function readSkill(id: string): string {
  return readFileSync(join(skillsRoot, id, "SKILL.md"), "utf8");
}

describe("autonomous signup skills", () => {
  it("browser-use allows agent email verify and CAPTCHA attempt-first", () => {
    const md = readSkill("browser-use");
    expect(md).not.toMatch(/Do not automate inbox magic links/i);
    expect(md).toMatch(/HITL \+ Auto accept/i);
    expect(md).toMatch(/Email verify/i);
    expect(md).toMatch(/Attempt the challenge yourself first/i);
    expect(md).toMatch(/vault:agent/i);
  });

  it("signup-groq documents autonomous HITL/Auto loop", () => {
    const md = readSkill("signup-groq");
    expect(md).toMatch(/Autonomous loop \(HITL \+ Auto\)/i);
    expect(md).toMatch(/Email verify/i);
    expect(md).toMatch(/\*\*CAPTCHA:\*\* try first/i);
    expect(md).toMatch(/connect:groq/);
  });

  it("fill-inference and signup-opencode-console match free-roam policy", () => {
    const fill = readSkill("fill-inference");
    expect(fill).toMatch(/Autonomous fill \(HITL \+ Auto\)/i);
    expect(fill).toMatch(/Email verify/i);

    const oc = readSkill("signup-opencode-console");
    expect(oc).toMatch(/Autonomous loop \(HITL \+ Auto\)/i);
    expect(oc).not.toMatch(/\*\*Pauses\*\* for human login/i);
  });
});

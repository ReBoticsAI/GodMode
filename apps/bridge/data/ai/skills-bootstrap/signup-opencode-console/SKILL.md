---
name: signup-opencode-console
description: Playbook for OpenCode Console signup and Big Pickle. Prefer the seeded Workflow over improvising tool chains.
tools: ["run_workflow", "list_workflows", "get_ai_workflow_run", "list_ai_workflow_runs", "use_skill", "ask_user_choice", "ask_user_secure", "browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "todo_write", "open_guide_surface"]
---
Use when the user wants OpenCode Console free inference (Big Pickle) in GodMode.

Run **after Groq** when filling User Inference for Cloud-scale Browser Use. Prefer `run_workflow({ workflowId: "fill-user-inference" })` for the full path, or `signup-groq` first if they have no high-RPD key yet.

## Prefer the Workflow

GodMode already has skills, tools, rules, workflows, events, schedules, and hooks. Do not treat this skill as a lone chat script.

**Preferred entry**

```text
run_workflow({ workflowId: "signup-opencode-console" })
```

That seeded graph:

1. Loads this skill
2. Opens Browser to `https://opencode.ai/console` and drives signup/sign-in (HITL + Auto reuse of Vaulted logins)
3. Attempts CAPTCHA; escalates only if stuck. Verifies email in Browser with Vaulted mail login when needed
4. Mints an API key and `ask_user_secure` → `connect:opencode_console`
5. Verifies Big Pickle path and reports next steps

Poll with `list_ai_workflow_runs({ workflowId: "signup-opencode-console" })` and `get_ai_workflow_run`.

Fall back to the manual flow below only if the workflow is missing, disabled, or fails with a clear engine error.

## Product boundaries

This is **OpenCode Console** (payg + free models), not OpenCode Go ($10+/mo subscription) and not OpenCode Zen.

| Item | Value |
| --- | --- |
| Signup | https://opencode.ai/console |
| Vault secret id | `opencode-console-api-key` |
| First model | `big-pickle` |
| Apply | Vault → Advanced subscriptions → OpenCode Console → Big Pickle → Use for Intelligence |

## Autonomous loop (HITL + Auto)

1. `ask_user_choice` for which email / GitHub account to use. Capture site/mail logins once via `ask_user_secure` → `vault:agent:…`.
2. With **tool Auto accept**, gated tools auto-approve and you continue.
3. `use_skill('browser-use')` then `browser_session_create` with `allowHosts` including `opencode.ai` (and mail hosts when verifying).
4. Navigate to Console. **CAPTCHA:** try first; escalate only if stuck. **Email verify:** Browser mail + Vaulted credentials.
5. Create a personal API key, then `ask_user_secure` with `api_key_paste` destination `connect:opencode_console`.
6. Confirm Connected; select **big-pickle**; Use for Intelligence.
7. Smoke chat. On HTTP 403 for free models, say so and fall back to Groq Free Inference.
8. Next: `use_skill('fill-inference')` or continue Free Inference.

## Notes

- Free Big Pickle may train on prompts during its free period. Warn once for sensitive data.
- Credits are for paid Console models. Big Pickle is free while listed.
- Do not subscribe OpenCode Go unless the user asks.

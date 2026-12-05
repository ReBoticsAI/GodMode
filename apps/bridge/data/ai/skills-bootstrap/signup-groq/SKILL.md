---
name: signup-groq
description: Playbook for Groq Free Inference signup. Prefer the seeded Workflow. High daily request pool for driving later Browser Use signups.
tools: ["run_workflow", "list_workflows", "get_ai_workflow_run", "list_ai_workflow_runs", "use_skill", "ask_user_choice", "ask_user_secure", "browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "todo_write", "open_guide_surface"]
---
Use when the user needs their first Free Inference key, or when onboarding must gain a high-RPD driver for later Browser Use (OpenCode, Google, OpenRouter).

## Why Groq first

- Recurring free tier, no card required for Free plan.
- Small/fast models with large daily request pools (good for agent Browser loops).
- Already in Vault **Free Inference** and User Inference · Auto roster.
- Dogfoods the same cloud path Cloud signups will use (not local Gemma).

Platform **GodMode Inference · Auto** (Admin Groq / other supply) may power this chat until the user's own `groq-api-key` is in Vault. Those planes never pool keys.

## Prefer the Workflow

```text
run_workflow({ workflowId: "signup-groq" })
```

Or the parent fill path:

```text
run_workflow({ workflowId: "fill-user-inference" })
```

Fall back to the manual flow only if the workflow is missing or fails clearly.

## Targets

| Item | Value |
| --- | --- |
| Signup | https://console.groq.com/ |
| Keys | https://console.groq.com/keys |
| Vault secret id | `groq-api-key` |
| Apply | Vault → Free Inference → Groq → then User Inference · Auto in the chat footer |

## Autonomous loop (HITL + Auto)

1. Capture email / site / mail logins once via `ask_user_secure` → `vault:agent:…` (never echo in chat).
2. With **tool Auto accept**, gated tools auto-approve: reuse Vaulted logins, drive Browser, continue without waiting on the human.
3. `use_skill('browser-use')` then `browser_session_create` with `allowHosts` including `console.groq.com` and `groq.com` (add mail hosts when verifying email).
4. Navigate to console; signup/sign-in. **CAPTCHA:** try first; escalate with `ask_user_secure` (`blockerKind: captcha`) only if stuck.
5. **Email verify:** open mail in Browser with Vaulted credentials, grab link/code, return to Groq. Escalate only if mail blocks you.
6. Create an API key, then `ask_user_secure` with `api_key_paste` destination `connect:groq` (or `admin:groq` for Admin supply).
7. Confirm Free Inference Groq Connected. Tell them to select **User Inference · Auto**.
8. Next: `run_workflow({ workflowId: "signup-opencode-console" })` or continue `fill-user-inference`.

Do not invent passwords. Do not echo full API keys in chat.

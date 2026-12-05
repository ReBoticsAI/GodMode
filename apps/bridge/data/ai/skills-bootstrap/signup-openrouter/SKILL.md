---
name: signup-openrouter
description: Playbook for OpenRouter Free Inference signup. Prefer the seeded Workflow when present.
tools: ["run_workflow", "list_workflows", "get_ai_workflow_run", "list_ai_workflow_runs", "use_skill", "ask_user_choice", "ask_user_secure", "browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "todo_write", "open_guide_surface"]
---
Use when filling User Inference · Auto or Admin GodMode Inference with an OpenRouter key (free model pool + routing).

## Prefer the Workflow

```text
run_workflow({ workflowId: "signup-openrouter" })
```

Or the parent fill path:

```text
run_workflow({ workflowId: "fill-user-inference" })
```

## Targets

| Item | Value |
| --- | --- |
| Signup | https://openrouter.ai/ |
| Keys | https://openrouter.ai/keys |
| Vault secret id | `openrouter-api-key` |
| Apply | Vault → Free Inference → OpenRouter, or Admin → GodMode Inference |

## Manual flow (fallback)

1. `ask_user_choice` for email / account (or use the operator onboarding email).
2. `use_skill('browser-use')` then `browser_session_create` with `allowHosts` including `openrouter.ai`.
3. Sign up or sign in. On CAPTCHA / email verify: `ask_user_secure` (`blockerKind` email_verify or captcha, sessionId, surface browser).
4. Create an API key, then `ask_user_secure` with `api_key_paste` field destination `connect:openrouter` or `admin:openrouter`.
5. Confirm Connected. Next provider or continue `fill-user-inference`.

Do not invent passwords when the operator already provided one. Do not echo full API keys in chat.

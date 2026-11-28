---
name: signup-google-ai
description: Playbook for Google AI Studio (Gemini) Free Inference signup. Prefer the seeded Workflow when present.
tools: ["run_workflow", "list_workflows", "get_ai_workflow_run", "list_ai_workflow_runs", "use_skill", "ask_user_choice", "ask_user_secure", "browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "todo_write", "open_guide_surface"]
---
Use when filling User Inference · Auto or Admin GodMode Inference with a Google AI Studio / Gemini API key.

## Prefer the Workflow

```text
run_workflow({ workflowId: "signup-google-ai" })
```

Or the parent fill path:

```text
run_workflow({ workflowId: "fill-user-inference" })
```

## Targets

| Item | Value |
| --- | --- |
| Signup / Studio | https://aistudio.google.com/ |
| Keys | https://aistudio.google.com/apikey |
| Vault secret id | `google-ai-api-key` |
| Apply | Vault → Free Inference → Google AI / Gemini, or Admin → GodMode Inference |

## Manual flow (fallback)

1. Google account required (operator onboarding email when provided).
2. `use_skill('browser-use')` then `browser_session_create` with `allowHosts` including `aistudio.google.com`, `accounts.google.com`, `google.com`.
3. Sign in. On 2FA / consent: `ask_user_secure` (`blockerKind` login or otp, sessionId, surface browser).
4. Create an API key, then `ask_user_secure` with `api_key_paste` field destination `connect:google_ai` or `admin:google_ai`.
5. Confirm Connected. Next provider or continue `fill-user-inference`.

Do not invent passwords when the operator already provided one. Do not echo full API keys in chat.

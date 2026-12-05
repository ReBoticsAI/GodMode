---
name: fill-inference
description: Fill User Inference · Auto via seeded Workflows. Groq first (high-RPD), then OpenCode Big Pickle, then Google / OpenRouter / paid.
tools: ["run_workflow", "list_workflows", "get_ai_workflow_run", "list_ai_workflow_runs", "use_skill", "ask_user_choice", "ask_user_secure", "browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "todo_write", "open_guide_surface"]
---
Use when the user wants to fill their User Inference · Auto pool (first key or more keys).

## Planes (never pool keys)

1. **GodMode Inference · Auto** (Admin/env): onboarding driver only. Prefer **Groq** on the platform roster so Cloud signup Browser Use has a large free request pool (not local Gemma for scale dogfood).
2. **User Inference · Auto** (Vault): the user's own Free Inference + paid keys. Never mixed with Admin keys.

Same free-provider catalog; separate API key stores. One Auto router (`plane=platform|user`).

**Handoff:** After the user has Vault Free/Paid Inference keys, GodMode Inference · Auto turns off for them (Admins exempt). Switch chat to **User Inference · Auto**.

## Prefer Workflows

| Goal | Workflow |
| --- | --- |
| Full fill path | `run_workflow({ workflowId: "fill-user-inference" })` |
| First high-RPD key | `run_workflow({ workflowId: "signup-groq" })` |
| OpenCode Big Pickle | `run_workflow({ workflowId: "signup-opencode-console" })` |

Order: **Groq → OpenCode → Google AI / OpenRouter → paid Supported**. OpenCode Zen is retired; do not add Zen for new Auto. Admin supply uses one OpenCode Console key (`opencode_console`); Probe unions Models + Go catalogs.

## Free Inference (User Inference · Auto)

| Provider | Signup | Vault secret id | When |
| --- | --- | --- | --- |
| Groq | console.groq.com | groq-api-key | **First** (driver for later Browser Use) |
| OpenCode | opencode.ai/console | opencode-console-api-key | Second (model `big-pickle`; same Console key as Admin) |
| OpenRouter | openrouter.ai | openrouter-api-key | After Groq |
| Google AI / Gemini | aistudio.google.com/apikey | google-ai-api-key | After Groq |

## Paid / Supported (also feed User Auto)

| Provider | Signup | Vault secret id |
| --- | --- | --- |
| DeepSeek | platform.deepseek.com | deepseek-api-key |
| Z.AI payg | z.ai | zai-api-key |
| Qwen / DashScope | modelstudio.console.alibabacloud.com | dashscope-api-key |

## Autonomous fill (HITL + Auto)

1. Confirm the email to use (`ask_user_choice` / secure field). Capture site/mail logins once into **Agent Vault** (`vault:agent:…`).
2. With **tool Auto accept** (free roam), HITL gates auto-approve: reuse Vaulted logins, continue Browser signup without waiting on the human.
3. `use_skill('browser-use')` + Browser tools. Prefer Sign in with Google / SSO when the site supports it.
4. **CAPTCHA:** attempt first; escalate only if stuck. **Email verify:** Browser to mail with Vaulted credentials; escalate only if blocked.
5. API key paste: `ask_user_secure` with `connect:…` into **User Vault** (or `admin:…` only when configuring Admin supply). Do not echo keys in chat.
6. Select **User Inference · Auto** in the chat footer.

Do not invent passwords. Do not put keys in chat transcripts when a Vault write exists.

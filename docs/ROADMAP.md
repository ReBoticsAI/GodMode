# Roadmap

The GodMode Roadmap Project #1 is the execution board. Docs describe shipped behavior. Issues carry intent. The board is the plan.

Project: https://github.com/users/ReBoticsAI/projects/1

## Status model

| Status | Meaning |
|--------|---------|
| **Roadmap** | Epic portfolio and maps. Outcome-sized, not scheduled. |
| **Backlog** | Real work, prioritized, not ready to start. |
| **Ready** | Fully specified and agent-executable. WIP limit 2. |
| **In progress** | Actively worked. One branch or PR per issue. |
| **Waiting Deploy** | Merged on the launch branch, awaiting release validation. |
| **Done** | Shipped and verified. |

## Current focus

- Launch branch: `feat/chat-first-shell`. Feature PRs target it until the v2.0.0 launch merge.
- Completed launch epics: chat-first shell (#867), AI Elements chat core (#896), AI Elements full app (#905), unified capability path (#921), RSI autonomy (#922), Harness2 (#862), demo media (#915).
- Open work is tracked on the board. See the Ready column for the next executable issue.

## Working loop

1. Pick the top Ready issue that is unassigned and has no `wip` label.
2. Claim it: assign yourself, add `wip`, and comment the branch name.
3. Work on `feat/<issue>-<slug>` or `fix/<issue>-<slug>`.
4. Test the user-visible path in the browser, then run the relevant checks.
5. Open a PR that says `Closes #<issue>` and includes verification output.
6. Merge moves the issue to Waiting Deploy. Release validation moves it to Done.
7. Do not start a second epic while one is In progress.

## Agent work protocol

- Claim with assignee, the `wip` label, and a branch comment before changing code.
- One active epic at a time. Child issues may run in parallel only when the epic says so.
- Use the browser for UI work and the test suite for the backend. Fix blocking bugs found on the way.
- Keep the issue, PR, and board item in sync. Move the board item at merge, not before.
- PRs target `feat/chat-first-shell` until the launch merge. Never merge to `main` before launch.
- Reference issue numbers. Do not add agent attribution or tooling footers.
- Docs-only clarification PRs can skip the full kernel gate but must state that CI impact is none.

## Issue contract

Every epic carries:

- Outcome and why now.
- Success criteria.
- Scope and non-goals.
- Children as native sub-issues or a checked list.
- Docs to update.
- Verification.

Every Ready issue carries:

- Context and files.
- Steps.
- Acceptance.
- Verify commands.
- Out of scope.
- Dependencies.

## Ready contract

A Ready issue is fully specified and agent-executable:

- The desired behavior is unambiguous.
- File paths or surfaces are listed.
- Acceptance is testable.
- Verification commands are listed.
- Dependencies are merged.
- No open product decision remains. If one does, ask before starting.

## Milestones

- `v2-chat-shell`
- `v2-ai-elements`
- `v2.1-onboarding`
- `v2.2-cloud-ga`

## Labels

- Type: `epic`, `enhancement`, `bug`, `documentation`, `chore`, `research`, `decision`.
- Area: `area:shell`, `area:chat`, `area:kernel`, `area:inference`, `area:cloud`, `area:marketplace`, `area:data`, `area:security`, `area:ux`.
- Claim: `wip`.
- Parked: `on-the-fence`, `plugin-backlog`. Do not pick these up.

## Size

Sizes are set on epics only. They reflect scope, not calendar time.

## Sources of truth

- Shipped behavior: [FEATURES.md](FEATURES.md) and [features/](features/).
- Architecture: [architecture/](architecture/).
- Work intent and execution: Project #1 and the issues.
- Plans: [plans/](plans/).
- Naming: [NAMING.md](NAMING.md).
- Positioning: [POSITIONING.md](POSITIONING.md).

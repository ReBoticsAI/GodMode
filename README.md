# GodMode

[![CI](https://github.com/ReBoticsAI/GodMode/actions/workflows/ci.yml/badge.svg)](https://github.com/ReBoticsAI/GodMode/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/tag/ReBoticsAI/GodMode?label=release)](https://github.com/ReBoticsAI/GodMode/releases/latest)
[![License: Open Source](https://img.shields.io/badge/Open%20Source-GodMode%20License%201.0-blue.svg)](https://github.com/ReBoticsAI/GodMode/blob/main/LICENSE)

**GodMode is the Command Center where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.**

<!-- Hero demo: GitHub inline video needs a github.com CDN URL (release or user-attachments). Local/repo path kept as fallback. -->
<video
  src="https://github.com/ReBoticsAI/GodMode/releases/download/demo-assets/demo.webm"
  poster="docs/assets/readme/godmode-hero-poster.png"
  width="900"
  controls
  muted
  autoplay
  loop
  playsinline
>
  <a href="docs/assets/readme/demo.webm">GodMode chat-first shell demo (WebM)</a>
</video>

![GodMode chat-first shell](docs/assets/readme/demo.gif)

> Demo also as [WebM](docs/assets/readme/demo.webm) · [GIF](docs/assets/readme/demo.gif)

## Why GodMode

- **Free to self-host** — open source under the GodMode License. Clone it, run it locally, keep your data on your machine.
- **Inference Router** + **Systems‑1 Prompt Router** — included multi-provider supply routing and local turn routing. BYO keys or Cloud Auto.
- **Marketplace** — install Official and Community packs. Earn by selling to other GodMode users.
- **Cloud when you want it** — same Command Center, hosted for convenience.
- **Digital You** — twin stand-in sharing Calendar, Tasks, and Vault.
- **Chat-first home**: Directory, chat, and one drawer for you, your people, and your agents.
- **AI Elements UI**: one visual system across the signed-in app, marketing, and public pages, with light and dark parity.

## Get started

**Requirements:** Node.js 22.13+, npm 10+

```powershell
git clone https://github.com/ReBoticsAI/GodMode.git
cd GodMode
npm install
npm run rebuild:natives
copy apps\bridge\.env.example apps\bridge\.env
npm run dev
```

Open **http://localhost:5173**, sign up, and talk to **Intelligence**. Full walkthrough: [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md).

| | |
|--|--|
| Features | [docs/FEATURES.md](docs/FEATURES.md) |
| Architecture | [docs/architecture/index.md](docs/architecture/index.md) |
| Naming (internal ↔ marketing) | [docs/NAMING.md](docs/NAMING.md) |
| Roadmap | [GodMode Project](https://github.com/users/ReBoticsAI/projects/1) |
| Chat-first UX | [docs/CHAT_FIRST_SHELL.md](docs/CHAT_FIRST_SHELL.md) |

Desktop installers and Docker: [docs/RELEASES.md](docs/RELEASES.md) · [DEPLOY.md](DEPLOY.md).

## License

[GodMode License 1.0](LICENSE). Vulnerability reporting: [SECURITY.md](SECURITY.md).

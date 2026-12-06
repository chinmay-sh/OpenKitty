<div align="center">

<img src="apps/mobile/assets/kitty.svg" width="132" alt="OpenKitty mascot" />

# OpenKitty

**Your own AI agent: self-hosted, private, and in your pocket.**

Chat, delegate work, browse the web, read mail and calendar, and talk to it by voice,
from Android, iOS or the browser. Everything runs on a server you control.

[![License: MIT](https://img.shields.io/badge/license-MIT-2f9e44.svg)](LICENSE)
![Self-hosted](https://img.shields.io/badge/self--hosted-one%20command-f2a35a.svg)
![Platforms](https://img.shields.io/badge/app-Android%20%C2%B7%20iOS%20%C2%B7%20Web-4b8bbe.svg)
![Docker](https://img.shields.io/badge/docker-amd64%20%C2%B7%20arm64-2496ed.svg)
![Databases](https://img.shields.io/badge/db-SQLite%20%C2%B7%20Postgres%20%C2%B7%20MySQL-6c757d.svg)

[Quick start](#-quick-start) · [Features](#-features) · [Phone app](#-on-your-phone) · [Configuration](#%EF%B8%8F-configuration) · [Self-hosting guide](docs/SELF-HOSTING.md) · [Releases](https://github.com/chinmay-sh/OpenKitty/releases/latest)

<br />

<img src="docs/screenshots/signin.png" width="230" alt="Sign in" />&nbsp;&nbsp;
<img src="docs/screenshots/home.png" width="230" alt="Chat with a table the agent drew" />&nbsp;&nbsp;
<img src="docs/screenshots/tasks.png" width="230" alt="Tasks with an upcoming scheduled task, dark theme" />

</div>

---

## 🚀 Quick start

You need [Docker](https://docs.docker.com/get-docker/). That's it.

```bash
git clone https://github.com/chinmay-sh/OpenKitty.git && cd OpenKitty
docker compose up -d
```

1. **Get your access key:** it is generated on first start.
   ```bash
   docker compose logs openkitty | grep "Access key"
   ```
2. **Open** <http://localhost:8787> and sign in with it.
3. **Add a model** so the agent can think. Create a `.env` next to `compose.yaml`:
   ```env
   MODEL=openai/<model-id>
   OPENAI_API_KEY=sk-...
   ```
   Then run `docker compose up -d` again. Anthropic (`ANTHROPIC_API_KEY`) and Gemini (`GOOGLE_API_KEY`) work too.

No database to install, no keys to generate by hand: data lives in SQLite inside the `openkitty-data` volume, and the server creates its own secrets. Until a model is set, the chat simply tells you how to add one.

> [!TIP]
> Want more? Every extra is one flag away: `docker compose --profile browser up -d` adds a hardened Chromium the agent can browse with. See [optional services](#-optional-services).

**Running it on a server or VPS?** Follow the [self-hosting guide](docs/SELF-HOSTING.md): [deploy on a VPS](docs/SELF-HOSTING.md#deploy-on-a-vps) with HTTPS through Tailscale, a Cloudflare Tunnel or your own domain, plus [backups and upgrades](docs/SELF-HOSTING.md#backups-and-upgrades).

## ✨ Features

| | |
| --- | --- |
| 📱 **A proper app** | Five tabs (Chat, Tasks, Plans, Computer, You), every item on its own screen, light and dark themes. One codebase for Android, iOS and the web. |
| 💬 **Chat that keeps going** | Streamed replies, side chats with their own context, history that survives restarts, follow-up queue, stop anytime. Delete side chats or clear the main chat without touching memory. |
| 🧱 **Answers you can scan** | For structured answers the agent draws native cards right in the chat: tables, key numbers, checklists, lists with links, progress bars and timelines. |
| ✨ **Skills** | Import Agent Skills (folders with a `SKILL.md`) from any public GitHub repo, in Settings or by asking in chat. The agent can also save its own. Skill scripts run on the Linux computer, which ships with PDF, Word, PowerPoint and Excel libraries. |
| 🖼️ **Artifacts** | The agent makes interactive pages and documents you open right in the chat (sandboxed, no network). |
| 🧰 **Delegated work** | Durable background tasks with plans, progress, pause/resume/retry, and approvals. Goals, milestones and page watches. |
| ⏰ **Scheduled tasks** | "Remind me every Monday at 9" or "summarise my week on Fridays": tasks can start later and repeat (daily, weekdays, weekly, monthly) in your time zone, and notify you on each run. |
| 🌐 **Web & computer** | Web search (TinyFish or Parallel), a persistent Chromium the agent can drive and fill forms in (including embedded frames; submit buttons wait for your OK), and you can take over. Plus an optional isolated Linux computer. |
| 🔑 **Website logins** | Save site logins in the app or use your [Bitwarden](docs/BITWARDEN.md) vault (cloud or self-hosted). The agent signs in without ever seeing the password, only on that login's own site, after you approve in chat. |
| 📬 **Mail & calendar** | Gmail and Google Calendar: search, read, draft. Every send or calendar change waits for your review. |
| 📄 **Documents** | Email attachment → PDF → filled form → reviewed reply, with native PDF viewing. CSV → spending summary. |
| 🎙️ **Voice mode** | Talk hands-free. Speech-to-text and text-to-speech via OpenAI-compatible APIs (OpenAI, Groq, self-hosted Whisper/Kokoro), Gemini or Deepgram, or on-device speech. |
| 🛡️ **Safe by design** | Prompt-injection guard: after reading web or mail content the agent can't save memories or schedule work without you. Approval scopes (once / this task / always; sends always ask). |
| 🧩 **Custom tools (MCP)** | Connect any remote MCP server from Settings, or just ask in chat ("add the MCP server at …"). Its tools show up for the agent automatically. |
| 🔐 **Secret vault** | Give the agent API keys without showing them to it: it only sees stand-in tokens, swapped in server-side for the one host you allowed. |
| 📊 **Usage cap** | A daily budget keeps a runaway loop from burning your API credits; background work pauses until tomorrow. |
| 📱 **Stays signed in** | Device sessions last 30 days and slide with use. See and revoke every device from Settings. |

## 📱 On your phone

1. Download **`openkitty-<version>-arm64.apk`** from the [latest release](https://github.com/chinmay-sh/OpenKitty/releases/latest) and install it.
2. On the sign-in screen, enter your **server address** and **access key**.

Your phone has to reach the server. Pick one:

| How | Setup |
| --- | --- |
| **Same Wi-Fi** | Add `OPENKITTY_BIND=0.0.0.0` to `.env`, run `docker compose up -d`, then use `http://<your-computer-ip>:8787`. |
| **Tailscale** (anywhere, private) | `docker compose --profile tailscale up -d` with `TS_AUTHKEY` set → `https://openkitty.<tailnet>.ts.net` |
| **Cloudflare Tunnel** (anywhere, public URL) | `docker compose --profile cloudflare up -d` with `TUNNEL_TOKEN` set → your hostname |

For a tunnel, also set `PUBLIC_API_URL=https://<that-address>` and `TRUST_PROXY=true`. Step-by-step: [Cloudflare Tunnel setup](#everything-on-a-server-behind-a-cloudflare-tunnel) or [remote access](docs/SELF-HOSTING.md#remote-access).

## ⚙️ Configuration

Everything is optional and goes in `.env` (the full list with comments is in [`.env.example`](.env.example)).

| Setting | What it does |
| --- | --- |
| `MODEL`, `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_API_KEY` | The model the agent uses. |
| `OPENKITTY_ACCESS_KEY` | Choose your own access key instead of the generated one. |
| `DATABASE_URL` | `postgres://…` or `mysql://…?allowPublicKeyRetrieval=true` instead of the built-in SQLite. |
| `STT_PROVIDER`, `TTS_PROVIDER` (+ `_BASE_URL`, `_API_KEY`, `_MODEL`) | Voice providers: `openai-compatible`, `gemini`, `deepgram`, `device`, `off`. |
| `GEMINI_LIVE_API_KEY` | Real-time voice typing through Gemini Live (otherwise the phone's recognizer types live, with an optional server pass for accuracy). Pick the engine in **Settings & security**. |
| `OPENKITTY_DAILY_LIMIT` | Daily usage budget in units (default 2000, `0` = off). |
| `OPENKITTY_BIND`, `OPENKITTY_PORT` | Where the server listens on your machine (default `127.0.0.1:8787`). |
| `TINYFISH_API_KEY` | Web search through TinyFish instead of Parallel, plus a `fetch_web` tool that reads full pages (TinyFish Fetch). Only TinyFish's search and fetch APIs are used. |
| `OPENAI_BASE_URL`, `OPENAI_CHAT_COMPLETIONS=true` | Use any OpenAI-compatible endpoint (OpenRouter, LiteLLM, your own proxy), e.g. `MODEL=openai/google/gemini-4-hydrogen`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connect Gmail and Calendar (see below). |
| `BW_CLIENTID`, `BW_CLIENTSECRET`, `BW_PASSWORD` (+ `BW_SERVER_URL`) | Let the agent sign in with your Bitwarden logins: Bitwarden cloud by default, or the EU cloud / a self-hosted server. See [docs/BITWARDEN.md](docs/BITWARDEN.md). |

<details>
<summary><b>Connect Gmail and Google Calendar</b></summary>

1. Create a Google OAuth **web** client with the Gmail and Calendar APIs enabled, and configure consent / test users.
2. Register `${PUBLIC_API_URL}/api/google/callback` as its redirect URI.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then `docker compose up -d`.
4. In the app open **Apps → Gmail** (or **Google Calendar**) and connect. Grant write access only when you need it; every send or calendar change still needs its own review.

Google credentials are encrypted at rest with the server's encryption key.
</details>

<details>
<summary><b>Web search and privacy</b></summary>

Web search is on by default. Set `TINYFISH_API_KEY` to use [TinyFish Search](https://docs.tinyfish.ai/tinysearch/api/search) (free up to 12,000 searches a day) and give the agent a `fetch_web` tool backed by [TinyFish Fetch](https://docs.tinyfish.ai/tinyfetch/reference) (free up to 1,000 URLs a day); otherwise it uses [Parallel's free, keyless Search MCP](https://docs.parallel.ai/integrations/mcp/search-mcp). Search sends model-generated queries and context (which may include parts of your conversation) plus a random per-chat session id to Parallel; see their [privacy policy](https://parallel.ai/privacy-policy). Turn it off with `WEB_SEARCH_ENABLED=false`.
</details>

## 🧩 Optional services

Plain `docker compose up -d` starts only the `openkitty` container. The extras are Compose profiles. List the ones you want in `.env` once, and every `docker compose up -d` starts them too:

```env
COMPOSE_PROFILES=browser,computer,cloudflare
```

(Or pass them each time: `docker compose --profile browser --profile computer up -d`.)

| Profile | Adds |
| --- | --- |
| `browser` | Hardened Playwright Chromium worker with persistent profiles and a live takeover console. Add `WORKER_TOKEN=<32+ random characters>` to `.env`. |
| `computer` | An isolated Linux computer for the agent and its skills (nonroot container, persistent `/workspace`, internet only to GitHub, PyPI and npm by default). Add `COMPUTER_ENABLED=true` to `.env`. It reaches Docker through a restricted proxy; anything that can create containers can effectively control the host, so only enable it on a machine you trust. |
| `postgres` / `mysql` | A database server. Point `DATABASE_URL` at it (examples in `compose.yaml`). |
| `tailscale` | Private HTTPS access from any of your devices. |
| `cloudflare` | A Cloudflare Tunnel to a public hostname (optionally behind Cloudflare Access). |
| `vaultwarden` | Your own Bitwarden-compatible password vault ([Vaultwarden](https://github.com/dani-garcia/vaultwarden)), reached through the same tunnel on a second hostname. OpenKitty can sign in with its logins. Setup: [docs/BITWARDEN.md](docs/BITWARDEN.md#run-your-own-vault-with-the-vaultwarden-profile). |

The browser and computer images are built on your machine. The first `up` builds them, which takes a few minutes.

### Everything on a server, behind a Cloudflare Tunnel

The server gets a public `https://` address with no open ports, plus the browser and the Linux computer.

1. **Create the tunnel.** In the [Cloudflare Zero Trust dashboard](https://one.dash.cloudflare.com), go to **Networks → Tunnels → Create a tunnel** and pick **Cloudflared**. Copy the token: the long string after `--token` in the install command. You don't need to run that command, because Compose runs `cloudflared` for you.
2. **Add a public hostname** to the tunnel, for example `openkitty.example.com`. Set the service type to **HTTP** and the URL to **`openkitty:8787`**: that's the container's name on the Compose network, not `localhost`.
3. **Write `.env`** next to `compose.yaml`:
   ```env
   COMPOSE_PROFILES=browser,computer,cloudflare

   MODEL=openai/<model-id>
   OPENAI_API_KEY=sk-...

   TUNNEL_TOKEN=<token from step 1>
   PUBLIC_API_URL=https://openkitty.example.com
   TRUST_PROXY=true

   WORKER_TOKEN=<output of: openssl rand -hex 24>
   COMPUTER_ENABLED=true
   ```
4. **Start it** and get your access key:
   ```bash
   docker compose up -d
   docker compose ps                          # openkitty, browser, cloudflared, docker-proxy, computer-proxy
   docker compose logs openkitty | grep "Access key"
   ```
5. Open `https://openkitty.example.com`, or enter that address in the app.

**To update later:**

```bash
git pull
docker compose pull openkitty                       # new server image
docker compose build browser computer-proxy computer-image   # rebuild the local images
docker compose up -d
```

Check the setup if something is missing:
- **Only `openkitty` started:** `COMPOSE_PROFILES` isn't in the `.env` in that folder.
- **The browser or computer is "not configured" in the app:** `WORKER_TOKEN` or `COMPUTER_ENABLED` is missing.
- **The tunnel gives a 502:** the hostname's URL isn't `openkitty:8787`.
- **Previews or PDFs don't open:** `PUBLIC_API_URL` isn't your tunnel address.

You can also put [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) in front of the hostname for an extra login. The Android app can't get through an Access login page, so use it only if you're on the web. Other ways in (Tailscale, Caddy) are covered in the [self-hosting guide](docs/SELF-HOSTING.md#remote-access).

**Browser sessions.** Each chat gets its own browser session (cookies and profile). Open sessions close after 30 idle minutes and reopen at the last page. Closed sessions unused for `BROWSER_SESSION_RETENTION_DAYS` (default 14; `0` keeps them) are deleted, and deleting a chat deletes its session. When the worker's 20 saved profiles are full, the least recently used closed session is deleted to make room. Open sessions and sessions an unfinished task uses are never deleted automatically. To delete one yourself: `DELETE /api/browsers/:id` closes it if open, then deletes its profile and record (`409` while a task uses it).


## 🏗️ How it fits together

```mermaid
flowchart LR
  App["📱 App<br/>Android · iOS · Web"] -->|AG-UI + REST| API["🐱 OpenKitty server<br/>Hono · task worker"]
  API --> DB[("SQLite / Postgres / MySQL")]
  API --> LLM["LLM provider"]
  API --> Speech["Speech provider"]
  API --> Browser["Chromium worker"]
  API --> Computer["Linux computer"]
  API --> Google["Gmail · Calendar"]
```

| Directory | What's inside |
| --- | --- |
| `apps/server` | API, agent engine, threads, vault, approvals, usage cap, speech, persistence. |
| `apps/mobile` | One Expo app for Android, iOS and web. |
| `apps/worker` | Token-protected Playwright browser service. |
| `apps/computer` | The isolated Linux computer image. |
| `packages/*` | Shared domain types and Google / browser adapters. |

## 🛠️ Development

Running without Docker is fine too (Node 22+ and pnpm 11):

```bash
pnpm install
pnpm dev        # API on http://localhost:8787 (local sample workspace)
pnpm dev:web    # web app on http://localhost:8081
```

```bash
pnpm lint && pnpm typecheck && pnpm test
```

Android builds need the Android SDK and JDK 17 (Expo Go won't work because the PDF reader is native): `pnpm --dir apps/mobile android`. More in [CONTRIBUTING.md](CONTRIBUTING.md).

**Releases:** pushing a tag like `v0.2.0` builds the multi-arch Docker image (`ghcr.io/chinmay-sh/openkitty`), the Android APK, and a GitHub release. See [releases](docs/SELF-HOSTING.md#releases-prebuilt-image-and-apk).

## 🙏 Credits

OpenKitty stands on two open-source agents:

- **[OpenFuse](https://github.com/CopilotKit/openfuse)** by CopilotKit (MIT): the app, server, task engine, browser worker and Linux computer.
- **[Amuse](https://github.com/replit/amuse)** by Replit (Apache-2.0): the ideas and code behind the secret vault, prompt-injection guard, approval scopes, usage cap and voice mode.

See [NOTICE](NOTICE) for attribution.

## 📄 License

[MIT](LICENSE). Website, email and document content is treated as evidence, never as permission to act.

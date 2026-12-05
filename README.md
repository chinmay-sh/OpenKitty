<div align="center">

# OpenKitty

**A self-hosted personal agent with a browser, terminal, files, and work that keeps going.**

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

OpenKitty is a self-hosted personal agent for Android, iOS, and the web. Ask for an outcome: the agent plans, shows its work, and asks before it acts. Everything runs on your own server with no cloud account — chat threads, tasks, documents, and browser sessions are stored locally in the app's own database.

OpenKitty is built on [OpenFuse](https://github.com/CopilotKit/openfuse) by CopilotKit (MIT), with selected features ported from [Amuse](https://github.com/replit/amuse) by Replit (Apache-2.0). See [NOTICE](NOTICE).

> **Alpha, for self-hosting and building on.** Open-ended reasoning and live Google accounts require their own configuration. See [what is verified](docs/VERIFICATION.md) and the [roadmap](ROADMAP.md).

## What it does

OpenKitty runs its own API server, task worker, and browser worker. The computer combines **persistent Chromium and an optional Linux workspace**: the agent can browse public pages, run commands in its own container, work with files, and move PDFs between the computer and the app. You can open its browser or terminal and continue the work. You can inspect and change the source under the MIT license.

| Surface | What runs in this alpha |
| --- | --- |
| **Chat** | Headless chat with streamed AG-UI events, mailbox search and reading, send/stop in one input pill, a visible follow-up queue, retained drafts, delegated tasks, and inline email, browser, PDF, plan, and finance cards. |
| **Chat threads** | Thread list, rename, archive, and history replay stored in the app's own database — no cloud service. |
| **Agent computer** | Persistent browser profiles and takeover console; optional isolated Linux terminal, saved command receipts, editable workspace files, and PDF transfer. |
| **Activity** | Durable task plans, progress, input requests, pause/resume/cancel/retry, approvals, and saved receipts. SQL leases recover interrupted work. |
| **Ideas** | Suggestions with source evidence; edit, accept, or dismiss. Sent replies and completed matching work are excluded. |
| **Goals & Tracking** | Goals and milestones; recurring public-page checks for changes, text availability, or USD price thresholds, with deduplicated alerts and failure backoff. |
| **Documents** | Email attachment → PDF → requested form values → filled copy → reviewed reply → receipt. Native/web PDF viewing, paging, zoom, supported fields, and sharing. |
| **Finance** | Import transaction CSV to create a spending summary with categories, transactions, and a savings-goal action. |
| **Gmail & Calendar** | Google OAuth adapters, complete mail threads, drafts/attachments, calendar discovery, and reviewed event creation/update/deletion. Live credentials required. |
| **Personal context** | Editable name, tone, avatar, and memories. Background-update preferences and durable in-app notifications. |

The [feature inventory](docs/FEATURES.md) describes implemented capabilities and planned extensions.

## In progress

Selected features ported from Amuse are planned or in progress, not finished:

- Daily usage cap.
- Prompt-injection guard on memories and schedules.
- Approval scopes (once / this task / this site / always; purchases and sends always ask).
- Secret vault with stand-in tokens.
- Voice mode.

## Self-host

See **[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)** for the full guide: Docker quick start, choosing SQLite/Postgres/MySQL, remote access via Tailscale or Cloudflare Tunnel, the browser worker profile, voice providers, and building the Android APK.

Without Docker:

```sh
pnpm install
cp .env.example .env
pnpm dev        # API on http://localhost:8787
pnpm dev:web    # web app on http://localhost:8081
```

Sample mode stays on localhost and uses fictional data. For iOS or Android development builds, use `pnpm --dir apps/mobile ios` or `pnpm --dir apps/mobile android`. The PDF reader needs a native build; Expo Go does not work.

## Configure the agent and Google

Copy the commented settings in [.env.example](.env.example) into your private `.env`:

1. Set `AGENT_BACKEND=model`, `MODEL=provider/model-id`, and the matching provider key. The configured OpenAI, Anthropic, or Google provider is used. Fictional data can still be used with a real model. Provider keys stay on the server.
2. For personal mail/calendar, set `WORKSPACE_MODE=live`, a random `OPENKITTY_ACCESS_KEY` of at least 24 characters, and `TOKEN_ENCRYPTION_KEY` containing 32 random bytes encoded as base64. Restart the API.
3. Configure a Google OAuth web client with Gmail and Calendar APIs enabled. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; register `${PUBLIC_API_URL}/api/google/callback` as its redirect URI. Configure consent/test-user access in your Google project.
4. Open **Apps → Gmail** (or **Google Calendar**), connect read access, and grant write access when needed. Every send or calendar change still requires its own stored review. Changing/disconnecting the account invalidates pending connection-bound work.

Google credentials are encrypted at rest. File URLs and browser consoles use short-lived signatures. This deployment uses one owner protected by a shared access key; it is not a multi-tenant authentication system. Use HTTPS and restricted network access for a remote host. Keep the default local-data mode on loopback.

## Public web search

Web search is enabled by default. Set `WEB_SEARCH_ENABLED=false` on the API and any separate task worker to disable it. With a configured model, delegated tasks and built-in model chat (`AGENT_BACKEND=model`) use [Parallel's free, keyless Search MCP](https://docs.parallel.ai/integrations/mcp/search-mcp) as their built-in search provider. Ask, for example, "Find the official React Native setup instructions and cite the sources." Results include source URLs and excerpts; delegated tasks save them as evidence.

Search sends model-generated queries and context, which may include information from your conversation or task, plus a random per-chat/task session identifier to Parallel. See [Parallel's privacy policy](https://parallel.ai/privacy-policy). Free access is rate limited; failures are reported without a paid fallback. Stopping chat or interrupting a task cancels its search.

## Browser worker

Set `BROWSER_WORKER_URL=http://127.0.0.1:8790` and a random `WORKER_TOKEN` of at least 32 characters in `.env`.

```sh
pnpm --dir apps/worker exec playwright install chromium
pnpm dev:browser
```

Or use `docker compose --profile browser up --build -d`. The same token must reach the API and worker. Sessions have persistent Chromium profiles; the app can open a live screenshot console and import PDF downloads. Agent tools can read public pages and hand interactive work to the person. [Worker setup and boundaries](apps/worker/README.md).

## Persistence and operation

### Linux terminal and workspace

Build the computer image, enable it on the API, then open **Computer → Terminal → Start computer**:

```sh
docker build -t openfuse-computer:local apps/computer
COMPUTER_ENABLED=true pnpm dev
```

The API needs access to the Docker CLI and engine. Commands run in a nonroot container with no host-directory mounts or credentials. A named `/workspace` volume retains files when stopped. Terminal networking is disabled; public web access uses the browser worker. Commands have a 30-second limit and saved output/exit receipts. **Files** supports folders, text editing, and PDF transfer to/from Documents. This is a Linux container, not a full operating-system VM. [Setup, Colima option, and boundaries](docs/COMPUTER.md).

### Application storage

By default, the SQLite database (`DATA_DIR/openkitty.db`), documents, and the signing key live in `.openkitty/`; browser profiles live in `.openkitty/browser-profiles/`. Keep that directory private and back it up. The API hosts the task worker. The host must remain running for background work.

For a separate task worker, configure the same `DATABASE_URL` (Postgres or MySQL), secrets and shared `DATA_DIR` for both processes, then set `TASK_WORKER_ENABLED=false` on the API and run `pnpm dev:worker`. Production commands are `pnpm build:server`, `pnpm start` and `pnpm start:worker`. Run one API instance; task workers coordinate through SQL leases.

No hidden retry occurs after an uncertain external write. Review its provider outcome before creating a replacement. Pausing/cancelling prevents subsequent task steps; an already approved in-flight provider request may finish.

## Architecture

```mermaid
flowchart TD
  Client[Expo / React Native / Web] -->|AG-UI and authenticated API| API[Hono API]
  API --> Tasks[Durable task worker]
  API --> Store[(SQLite / Postgres / MySQL)]
  API --> Threads[(Local chat threads)]
  Tasks --> Store
  Tasks --> Review[Stored action review]
  Review --> Google[Gmail / Calendar adapters]
  Tasks --> Browser[Chromium worker + persistent profiles]
  API --> Browser
  API --> Computer[Optional Docker Linux computer]
  Tasks --> Computer
  Computer --> Volume[(Persistent workspace volume)]
  Tasks --> Files[PDF files + structured artifacts]
```

| Directory | Purpose |
| --- | --- |
| `apps/mobile` | Shared iOS, Android, and web UI with headless agent hooks. |
| `apps/server` | API, identity boundary, task engine, reviews, files, and persistence. |
| `apps/worker` | Token-protected Playwright browser service with persistent profiles. |
| `apps/computer` | Nonroot Linux image, bounded filesystem helper, and real container verification. |
| `packages/domain` | Shared types and request validation. |
| `packages/integrations` | Google and browser protocol adapters. |
| `packages/backends` | Optional OpenBot HTTP adapter and its identity boundary. |
| `tests` | Workflow, runtime, persistence, provider-contract, and authorization tests. |

### OpenBot compatibility

This repo's native client and personal-agent workflows run without OpenBot. The disabled OpenBot adapter is pinned and contract-tested against upstream interfaces. Live user/session bridging, routine mapping, and computer backend wiring remain future work. [Integration contract](docs/OPENBOT-INTEGRATION.md).

## Demos

The [recording notes](docs/DEMO.md) describe how the bundled demos were made and how to reproduce them: an iPhone browser session with takeover, and a desktop email → research flow with inline results. The [Jev aquarium-trip demo](docs/demos/jev-generative-ui.md) walks through clarification choices, sourced exhibit cards, and a confirmed selection.

## Development

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build:server
pnpm build:web
pnpm build:ios
pnpm build:android
pnpm --dir apps/worker typecheck
pnpm test:browser
pnpm test:computer
```

Platform build scripts export JavaScript/Hermes bundles; they do not produce signed app binaries. Browser checks use controlled HTTP fixtures; the local check requires installed Chromium, and the container check requires Docker and registry access to build its image. See [contribution guidance](CONTRIBUTING.md) and [verification results](docs/VERIFICATION.md).

## Contributing

Open an issue for substantial architecture or connector changes. Small fixes can go directly to a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md); security reports follow [SECURITY.md](SECURITY.md).

## License

MIT licensed. Derived from OpenFuse by CopilotKit; see [NOTICE](NOTICE) for attribution, including Amuse-derived portions. Website, email, and document content supplies evidence, not permission to act.

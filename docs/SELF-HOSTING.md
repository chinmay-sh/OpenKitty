# Self-hosting OpenKitty

OpenKitty runs on your own server with no cloud account. Chat threads, tasks, documents, and browser sessions live in your own database. This guide covers Docker, deploying on a VPS, databases, remote access, the browser and Linux computer, skills, voice, backups, the Android app, and running without Docker.

## Quick start with Docker

Requires Docker with Compose. From the repository root:

```sh
docker compose up -d
docker compose logs openkitty | grep "Access key"
```

That is all. On first start the server generates its access key and token-encryption key and keeps them in the `openkitty-data` volume (`/data/access-key`, `/data/token-encryption-key`), so they survive restarts and upgrades. The image is pulled from `ghcr.io` when it is available to you; otherwise Compose builds it from this folder (`docker compose up -d --build` always builds).

The API and web app run at **http://127.0.0.1:8787**. Health check: `http://127.0.0.1:8787/api/health`. Sign in with the access key from the logs.

To chat, add a model to a `.env` next to `compose.yaml` and run `docker compose up -d` again:

```dotenv
MODEL=openai/<model-id>
OPENAI_API_KEY=sk-...
```

Optional: set your own `OPENKITTY_ACCESS_KEY` (24+ characters) or `TOKEN_ENCRYPTION_KEY` (32 random bytes, base64) in `.env`; configured values always win over generated ones. Keep the `openkitty-data` volume backed up: losing `/data/token-encryption-key` makes stored Google and vault secrets unreadable.

## Deploy on a VPS

Any small Linux server works: 1 vCPU and 2 GB RAM for chat and tasks, 4 GB if you also run the browser and the Linux computer. These steps assume Ubuntu or Debian.

1. **Install Docker** with the Compose plugin:
   ```sh
   curl -fsSL https://get.docker.com | sh
   ```
2. **Get OpenKitty** and start it:
   ```sh
   git clone https://github.com/chinmay-sh/OpenKitty.git && cd OpenKitty
   docker compose up -d
   docker compose logs openkitty | grep "Access key"
   ```
3. **Configure** a `.env` next to `compose.yaml` (all options: [.env.example](../.env.example)):
   ```dotenv
   MODEL=openai/<model-id>
   OPENAI_API_KEY=sk-...
   TZ=Europe/Berlin                  # the daily usage cap resets at local midnight
   WORKER_TOKEN=<openssl rand -hex 24>   # for --profile browser
   COMPUTER_ENABLED=true             # for --profile computer
   COMPOSE_PROFILES=browser,computer     # optional services that every `up` starts
   ```
   Then `docker compose up -d` again. Without `COMPOSE_PROFILES`, plain `up` starts only the `openkitty` container (or pass `--profile browser --profile computer` each time). The browser and computer images build on the server the first time, which takes a few minutes.
4. **Reach it securely.** The server listens on `127.0.0.1:8787` only, so nothing is exposed until you choose a way in:
   - **Tailscale** (recommended, private to your devices) or a **Cloudflare Tunnel**: see [Remote access](#remote-access). Neither needs an open port.
   - **Your own domain** with a reverse proxy on the host, for example [Caddy](https://caddyserver.com), which gets HTTPS certificates automatically. A `Caddyfile` with
     ```
     openkitty.example.com {
       reverse_proxy 127.0.0.1:8787
     }
     ```
     is enough. Then set `PUBLIC_API_URL=https://openkitty.example.com` and `TRUST_PROXY=true`.

   Don't set `OPENKITTY_BIND=0.0.0.0` on a VPS: that serves plain HTTP to the internet, and the access key would travel unencrypted.
5. **Firewall:** allow only SSH (and 80/443 if you use Caddy), e.g. `ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable`. Docker-published ports bypass `ufw`, which is one more reason to keep the default `127.0.0.1` binding.

Then install the [Android app](#android-app) and sign in with your `https://` address and the access key.

## Backups and upgrades

Everything lives in Docker volumes; `openkitty-data` is the one that matters (database, files, access key and the encryption key for saved secrets). Back it up with:

```sh
docker run --rm -v openkitty_openkitty-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/openkitty-data.tgz -C /data .
```

(Compose prefixes volume names with the project name, `openkitty`.) Losing `token-encryption-key` makes stored Google and vault secrets unreadable, so keep backups somewhere safe. With Postgres or MySQL, back up that database too.

To upgrade:

```sh
git pull
docker compose pull openkitty
docker compose build browser computer-proxy computer-image   # only if you use those profiles
docker compose up -d
```

Add your `--profile` flags to `up -d` unless `COMPOSE_PROFILES` is set in `.env`. Pin a release instead of `latest` with `OPENKITTY_VERSION=0.2.0` in `.env`; a pinned version stays put until you change it.

## Choose a database

SQLite is the default and needs no configuration: the database is a single file at `DATA_DIR/openkitty.db` (the `openkitty-data` volume in Docker).

To use a client/server database instead, set `DATABASE_URL` in `.env` and start the matching profile:

| Engine | Profile | `DATABASE_URL` |
| --- | --- | --- |
| SQLite (default) | — | unset, or `sqlite:/path/to/file.db` |
| Postgres | `postgres` | `postgres://openkitty:openkitty@postgres:5432/openkitty` |
| MySQL 8 | `mysql` | `mysql://openkitty:openkitty@mysql:3306/openkitty?allowPublicKeyRetrieval=true` |

```sh
docker compose --profile postgres up --build -d
```

After changing `DATABASE_URL`, restart the `openkitty` service. The `allowPublicKeyRetrieval` flag is needed for MySQL 8 password authentication without TLS on a private network. The compose credentials are defaults from `compose.yaml`; change them and the URL together if you customize.

## Remote access

Both options below terminate HTTPS for you. For either one, set in `.env` and restart:

```dotenv
PUBLIC_API_URL=https://<your hostname>
TRUST_PROXY=true
```

The API sends an SSE keepalive every 15 seconds so tunnels do not drop long replies.

### Tailscale

1. Start the sidecar: `docker compose --profile tailscale up --build -d` with `TS_AUTHKEY` in `.env` (from the Tailscale admin console).
2. The node serves HTTPS at `https://openkitty.<tailnet>.ts.net` (config in [infra/tailscale/serve.json](../infra/tailscale/serve.json)).
3. Set `PUBLIC_API_URL=https://openkitty.<tailnet>.ts.net` and `TRUST_PROXY=true`.

### Cloudflare Tunnel

1. In Cloudflare Zero Trust (**Networks → Tunnels → Create a tunnel → Cloudflared**), create a tunnel and copy its token (the string after `--token` in the install command; you don't run that command) to `TUNNEL_TOKEN` in `.env`.
2. Add a public hostname with service type **HTTP** and URL `openkitty:8787` (the container's name on the Compose network, not `localhost`).
3. Start it: add `cloudflare` to `COMPOSE_PROFILES` in `.env` and run `docker compose up -d` (or `docker compose --profile cloudflare up -d`).
4. Set `PUBLIC_API_URL=https://<your hostname>` and `TRUST_PROXY=true`.

Optional: put Cloudflare Access in front of the tunnel for an extra login layer.

## Browser worker

The browser profile runs Playwright/Chromium as a separate hardened container (no host port; reachable only on the compose network):

```sh
docker compose --profile browser up -d
```

Add one line to `.env` (the API already points at `http://browser:8790`):

```dotenv
WORKER_TOKEN=<32+ random characters, e.g. from: openssl rand -hex 24>
```

Without this profile, chat, drafts, and tasks still work; page reads, screenshots, and **Take control** do not.

## Linux computer

The computer profile gives the agent an isolated Linux container (nonroot, persistent `/workspace` volume, 30-second command limit). It ships Python with PDF, Word, PowerPoint and Excel libraries, which is what skills use:

```sh
docker compose --profile computer up -d
```

with `COMPUTER_ENABLED=true` in `.env`. It adds a Docker API proxy that only allows container, volume and exec calls, and builds the `openfuse-computer:local` image on first start. Be aware that anything allowed to create containers can effectively control the Docker host, so enable this only on a machine you trust.

Its internet access is set by `COMPUTER_INTERNET`:

| Value | What the computer can reach |
| --- | --- |
| `allowlist` (default) | Only GitHub, PyPI and npm (plus `COMPUTER_ALLOWED_HOSTS`), through the `computer-proxy` service. `git clone`, `pip install` and `npm install` work; a page that tricks the agent can't send your files anywhere else. |
| `full` | The whole internet, without that protection. |
| `off` | Nothing. |

Changing it replaces the computer on its next start; `/workspace` is kept. Details: [COMPUTER.md](COMPUTER.md).

## Website logins and Bitwarden

The agent can sign in to websites with logins you save in the app under **You → Secret vault → Website logins**. It never sees the password: the server types it, only on that login's own site, and each sign-in (and each submit-like click) waits for your approval in chat unless you allow it always.

Optionally it can also use your **Bitwarden** logins: Bitwarden cloud by default, the EU cloud or a self-hosted Bitwarden / Vaultwarden server. Add your API key and master password to `.env` and restart:

```dotenv
BW_CLIENTID=user.xxxxxxxx
BW_CLIENTSECRET=...
BW_PASSWORD=...
# BW_SERVER_URL=https://vault.bitwarden.eu   # only for the EU cloud or your own server
```

It works with the standard compose file as is: the server image includes the Bitwarden CLI and reads these from `.env`. To run your own vault next to OpenKitty, the `vaultwarden` profile starts [Vaultwarden](https://github.com/dani-garcia/vaultwarden) behind the same Cloudflare Tunnel. Full guide, including that profile and troubleshooting: [BITWARDEN.md](BITWARDEN.md).

## Custom tools (MCP)

Add remote MCP servers (streamable HTTP or SSE) in the app under **Apps → Custom tools (MCP)**, or ask the agent in chat ("add the MCP server at https://mcp.deepwiki.com/mcp and call it DeepWiki"). Optional auth headers are stored encrypted. Their tools appear to the agent as `mcp__<server>__<tool>`; like web content, their results are treated as untrusted data. See [apps/worker/README.md](../apps/worker/README.md) for the worker's API and network boundary.

## Skills

Skills are folders with a `SKILL.md` (instructions, plus optional scripts) that the agent loads when a job needs them, for example the [Anthropic skills](https://github.com/anthropics/skills) for PDF, Word, PowerPoint and Excel files. Import them from any public GitHub repository under **Apps → Skills**, or ask in chat ("import the pdf skill from https://github.com/anthropics/skills"). The agent can also save its own. Scripts run on the [Linux computer](#linux-computer), so enable it for skills that need them. No configuration is needed.

## Voice

### Voice typing in the app

With **Settings & security → "Voice button types instead of talking"** on, the mic types what you say into the message box. The **voice typing engine** decides how:

| Engine | How it works |
| --- | --- |
| Auto (default) | Gemini Live when the server has `GEMINI_LIVE_API_KEY`, otherwise Phone + server pass. |
| Gemini Live | Streams your voice to Gemini Live through the server; words appear as you speak. Needs `GEMINI_LIVE_API_KEY` (a Google AI Studio key; `GEMINI_LIVE_MODEL` defaults to `gemini-3.5-transcribe-live`). |
| Phone + server pass | Your phone's speech recognizer types live; when you stop, the server's speech-to-text model (`STT_MODEL`) re-transcribes the same audio and replaces the text if it heard something. |
| Phone only | Live typing with the phone's recognizer only. |
| Server only | Records, then the server transcribes when you stop. |

An engine that isn't available (no key, no recognizer on the phone) is marked in the picker; if you choose it anyway, the app says so and uses the next one in the Auto order. To turn an engine off for every device, leave its key out on the server: no `GEMINI_LIVE_API_KEY` disables Gemini Live, no `STT_PROVIDER` disables the server pass and Server only.

### Providers

Speech-to-text and text-to-speech are configured separately in `.env`:

- `STT_PROVIDER` / `TTS_PROVIDER`: `openai-compatible` | `gemini` | `deepgram` | `device` (TTS only: the phone speaks the reply) | `off`
- Per side: `STT_BASE_URL`, `STT_API_KEY`, `STT_MODEL` and `TTS_BASE_URL`, `TTS_API_KEY`, `TTS_MODEL`, `TTS_VOICE`

Defaults: `openai-compatible` when `OPENAI_API_KEY` is set (`gpt-4o-mini-transcribe` / `gpt-4o-mini-tts`, voice `alloy`); otherwise STT off and TTS device. Gemini uses `GOOGLE_API_KEY` or `GEMINI_API_KEY` (`gemini-2.5-flash` / `gemini-2.5-flash-preview-tts`, voice `Kore`). Deepgram uses `DEEPGRAM_API_KEY` (`nova-3` / `aura-2-thalia-en`).

Example with Groq:

```dotenv
STT_PROVIDER=openai-compatible
STT_BASE_URL=https://api.groq.com/openai/v1
STT_API_KEY=gsk_...
STT_MODEL=whisper-large-v3-turbo
```

A self-hosted OpenAI-compatible server (e.g. Speaches/faster-whisper or Kokoro) works the same way; the API key is optional there. A shared key such as `OPENAI_API_KEY` is never sent to an overridden `*_BASE_URL` — set `STT_API_KEY` / `TTS_API_KEY` explicitly.

## Android app

Build a standalone APK (needs the Android SDK and JDK 17; Expo Go does not work because `react-native-pdf` needs a native build):

```sh
cd apps/mobile
npx expo prebuild -p android
cd android
./gradlew assembleRelease
```

`EXPO_PUBLIC_API_URL` sets the default server address at build time; it can be changed later on the sign-in screen's **Server address** field, so one APK works with any server. Install on a phone or emulator:

```sh
adb install apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

Sign in with your server URL and access key. Device sessions last 30 days and slide with use; **Settings** lists signed-in devices and can revoke each one.

## Releases (prebuilt image and APK)

Pushing a version tag builds and publishes everything; nothing else runs automatically (the regular CI workflow is manual-only, started from the Actions tab).

```bash
git tag v0.2.0
git push origin v0.2.0
```

The `Release` workflow then:

1. Runs lint, typecheck, the test suite and the server build. A failure stops the release.
2. Builds the Docker image for `linux/amd64` and `linux/arm64` and pushes it to `ghcr.io/<owner>/openkitty:<version>` (and `:latest`).
3. Builds the Android APK for phones (`arm64-v8a`).
4. Creates a GitHub release with the APK, `compose.yaml` and `.env.example` attached.

Tags with a hyphen (for example `v0.2.0-beta.1`) become pre-releases and do not move `:latest`.

Notes:

- For a private repository the image is private too: run `docker login ghcr.io` with a token that has `read:packages`, or make the package public in its GitHub settings.
- `compose.yaml` already uses the published image (`ghcr.io/chinmay-sh/openkitty:latest`); set `OPENKITTY_VERSION=0.2.0` in `.env` to pin a release, then `docker compose pull openkitty && docker compose up -d`.
- The APK is signed with the default debug key from the Expo template. That is fine for sideloading and updates install over each other; Play Store publishing needs your own signing key.

## Run without Docker

Requires Node 22+ and pnpm 11.19.0:

```sh
pnpm install
cp .env.example .env
pnpm dev        # API on http://localhost:8787
pnpm dev:web    # web app on http://localhost:8081
```

Sample mode stays on loopback with fictional data. For live Google mail/calendar, set `WORKSPACE_MODE=live`, `OPENKITTY_ACCESS_KEY`, `TOKEN_ENCRYPTION_KEY`, and the Google OAuth client variables in `.env`; see the comments in [.env.example](../.env.example).

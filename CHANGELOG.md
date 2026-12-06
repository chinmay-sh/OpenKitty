# Changelog

## 0.2.0 — 2026-12-06

The app is rebuilt, and the agent learns to sign in, schedule and show its work.

- **New app:** Expo SDK 56 and Expo Router, gluestack-ui with light and dark themes, five tabs
  (Chat, Tasks, Plans, Computer, You), and every item on its own screen that survives a reload.
  Faster, clearer sign-in that keeps fields above the keyboard.
- **Website logins:** save site logins in the app, or use Bitwarden (cloud by default, EU or
  self-hosted via `BW_SERVER_URL`; see docs/BITWARDEN.md). The agent never sees passwords and asks
  before each sign-in and submit-like click, right in the chat.
- **Scheduled tasks:** start a task later or repeat it daily, on weekdays, weekly or monthly, in
  your time zone. Reminders and routines from chat; an "Upcoming" list on the Tasks tab.
- **Cards in chat:** the agent shows structured answers as native tables, stats, checklists,
  lists, progress bars and timelines.
- **Browser:** the agent fills forms (also inside embedded frames), submit clicks wait for
  approval, and old saved sessions are cleaned up.
- **TinyFish:** web search plus a `fetch_web` page reader when `TINYFISH_API_KEY` is set.
- Fixes: chat switching, the "Latest messages" pill, markdown lists, web-only warnings.

## 0.1.0-alpha — 2026-09-15

Initial public OpenFuse alpha.

- Native/web interface using CopilotKit React Native and AG-UI.
- Persistent browser computer, inline PDFs, structured artifacts, and optional Rich Threads integration.
- Durable delegated tasks, reviews/receipts, Ideas, Goals, Tracking, and editable memory.
- Google adapters, supported PDF workflows, and CSV spending summaries.
- Disabled, contract-tested OpenBot adapter for future backend integration.
- Native walkthrough recording, contributor docs, and CI for tests, builds, and real Chromium.
- Fixed Ideas suggesting sent replies or already completed matching work; restored task delegation in the persistent menu.

See [verification](docs/VERIFICATION.md) for actual coverage and [roadmap](ROADMAP.md) for incomplete integrations.

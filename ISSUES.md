# Issues

Status as of 2026-12-06. Everything below "Done" is committed on branch `app-remake`
(not pushed, not deployed). "Pending" is what's left.

## Done

1. **Slow first login / fields behind the keyboard.** Sign-in now fails in 30 s with a clear
   message, adds `http(s)://` to bare addresses, shows the form immediately, and the new sign-in
   screen scrolls fields above the keyboard (react-native-keyboard-controller).
2. **Layout overflow / hacky UI.** The app was remade: Expo SDK 56, Expo Router, gluestack-ui v5 +
   NativeWind, five tabs (Chat, Tasks, Plans, Computer, You), every item opens its own screen,
   theme tokens with light and dark (You → Appearance). Markdown lists, the header, the "Latest
   messages" pill and side-chat switching were fixed along the way. Mail and Calendar screens were
   removed on purpose (the agent reaches them through the Google connection).
3. **Website logins (server side).** Credential vault for site logins: the agent signs in with
   `login_with` (never sees the password), reads and fills forms with `browser_snapshot` /
   `browser_act`, and submit-like clicks wait for approval.
4. **TinyFish limited to search + fetch.** Built-in TinyFish tools are exactly web search and
   `fetch_web` (only when `TINYFISH_API_KEY` is set).
5. **Old browser sessions.** Closed sessions unused for 14 days are deleted, the LRU closed one makes
   room at the 20-profile limit, `DELETE /api/browsers/:id` exists, and the Computer tab shows
   "Saved sessions" with Delete.
6. **Website logins UI (2026-12-06).** You → Vault now has "Website logins": list, add (with a
   confirm-the-site step), delete, per-login "Always allow", the "sign in / submit without asking"
   switches and the allowed-submit-sites list. Sign-in and submit approvals show as Approve / Always
   for this site / Deny cards in chat (they tell the agent to continue), on the Vault screen, and on
   the task screen for background tasks.
7. **ui.tsx cleanup (2026-12-06).** The pop-up `Sheet` mode, `SheetsAsScreen` and the light-only
   `colors` / `s` styles are gone; `Sheet` is now just a detail page body. The mascot circle follows
   dark mode.
8. **Small fixes found in testing (2026-12-06).** `selectable` leaked onto `<span>` on web, an empty
   string rendered inside a View on the Computer tab while loading, and the switch "off" track was
   invisible on dark cards. End-to-end check on a fresh Docker stack: add a website login, ask the
   agent to sign in, approve in chat, agent retries through the browser worker; delegated task ran
   and reported back. Release APK built and opened on the emulator.

## Pending

### Check / ship
- **Deploy.** None of this is on https://openkitty.lairfrost.dev yet: build the web app
  (`pnpm build:web`, Expo Router `web.output: "single"`) and redeploy the server image. Push the
  `app-remake` branch / merge when happy.
- **Web check.** The remade app was only spot-checked on web early on (sign-in, tabs, a review
  screen). Do a full pass on web at phone and desktop widths, light and dark.
- **Visual pass on Android in both themes** for screens type-checked but not yet looked at:
  chat tool cards (browser, desktop, choices, artifacts, finance), voice mode, Computer terminal
  and files, delegate form, review / compose / event / PDF / browser-takeover screens, Reviews &
  receipts, goal and tracking detail. Dark mode was seen on You and Chat and looks right.
- **"Latest messages" pill:** fix is in (ignores its own scroll animation, rechecks when scrolling
  settles) but not yet confirmed on a device by tapping it.
- **New sign-in screen with the keyboard open** not yet tried on a device (needs signing out).
- **Real phone test** (not just the emulator), including larger system font sizes.

### Features to build or decide
- **Known gaps in browser form actions:** "submit" is detected by button name (a "Continue" that
  submits won't ask; an "Apply" that only opens a form asks needlessly); content inside frames
  (some payment widgets) isn't reachable; typed form data is lost if the browser idles 30 min.
- **Bitwarden under Docker.** Website logins also read Bitwarden through `BITWARDEN_SERVE_URL`
  (`bw serve`), and the app lists them with a "Bitwarden" tag. But the documented
  `http://127.0.0.1:8087` only works when the server runs outside Docker; in the compose setup the
  container can't reach a `bw serve` on the host's localhost. Needs a decision: a `bitwarden`
  compose profile running the CLI as a sidecar, or `host.docker.internal` docs. Not tried against a
  real Bitwarden vault yet.
- **TinyFish `fetch_web`** hasn't been tried against the live TinyFish API.
- **Agent-generated UI (CopilotKit generative UI).** CopilotKit 1.91 has
  `@copilotkit/react-native/generative-ui` (`render_ui`, A2UI): define a catalog of our gluestack
  components (cards, lists, stats, forms, choices) the agent can compose in chat. Not started.
- **Calendar as scheduled tasks.** Idea from today: instead of a calendar screen, treat calendar
  items as scheduled/recurring tasks (tasks already have a "scheduled" state). Needs a design chat.

### Cleanup / tech debt
- Detail pages (mail, compose, event, review, file, browser) still go through `/detail/[key]`,
  which holds the opened object in memory: a web reload there shows "This page is no longer open".
  Moving them to id-based routes (`/review/[id]`, `/file/[id]`…) would fix that.
- gluestack components are vendored under `components/ui`; files whose upstream types fail on
  React 19.2 / TS 6 are marked `// @ts-nocheck`. NativeWind is on `5.0.0-preview.4` (what gluestack
  tested); migrate when NativeWind v5 is stable (`:root.dark` selectors change there).
- Android release builds are signed with the debug keystore (fine for the emulator); set up a real
  release key before giving the APK to anyone.

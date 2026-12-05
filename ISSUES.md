# Issues

Status as of 2026-12-05 (end of day). Everything below "Done" is committed on branch `app-remake`
(not pushed, not deployed). "Pending" is what's left for tomorrow.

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

## Pending (for tomorrow)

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
- **Website logins UI.** The server has `/api/logins` (saved site logins, submit-approval settings,
  `PUT /api/logins/submit-sites`), but the app's Secret vault screen still only manages API
  secrets. Add: list/add/remove saved logins, the per-site / always-allow submit settings, and the
  sign-in / submit approval cards in chat. Endpoint notes are in the shared notes the vault
  session left.
- **Known gaps in browser form actions:** "submit" is detected by button name (a "Continue" that
  submits won't ask; an "Apply" that only opens a form asks needlessly); content inside frames
  (some payment widgets) isn't reachable; typed form data is lost if the browser idles 30 min.
- **TinyFish `fetch_web`** hasn't been tried against the live TinyFish API.
- **Agent-generated UI (CopilotKit generative UI).** CopilotKit 1.91 has
  `@copilotkit/react-native/generative-ui` (`render_ui`, A2UI): define a catalog of our gluestack
  components (cards, lists, stats, forms, choices) the agent can compose in chat. Not started.
- **Calendar as scheduled tasks.** Idea from today: instead of a calendar screen, treat calendar
  items as scheduled/recurring tasks (tasks already have a "scheduled" state). Needs a design chat.

### Cleanup / tech debt
- `src/ui.tsx` still exports the old `colors` / `s` styles and the pop-up `Sheet` mode; a few
  older components (e.g. `computer-workspace`, `details.tsx` event fields via `Field`) still use
  them. Finish moving the detail screens (`details.tsx`) into their own route files and delete
  the bridge (`SheetsAsScreen`, `/detail/[key]`).
- gluestack components are vendored under `components/ui`; files whose upstream types fail on
  React 19.2 / TS 6 are marked `// @ts-nocheck`. NativeWind is on `5.0.0-preview.4` (what gluestack
  tested); migrate when NativeWind v5 is stable (`:root.dark` selectors change there).
- Android release builds are signed with the debug keystore (fine for the emulator); set up a real
  release key before giving the APK to anyone.
- The mascot's pastel circle doesn't adapt to dark mode yet.

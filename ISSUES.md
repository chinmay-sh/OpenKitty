# Issues

Status as of 2026-12-06. v0.2.0 is merged to `main`, pushed and tagged; later fixes are on
`app-remake`. "Pending" is what's left.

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
9. **Bitwarden (2026-12-06).** Set `BW_CLIENTID`, `BW_CLIENTSECRET` and `BW_PASSWORD` in `.env` and
   the server runs the Bitwarden CLI itself: Bitwarden cloud by default, `BW_SERVER_URL` for the EU
   cloud or a self-hosted server (HTTPS). Off unless set. The Vault screen shows its status.
10. **Agent-generated UI (2026-12-06).** The app sends a catalog of eight themed components
    (InfoCard, StatGrid, ItemList, DataTable, Checklist, KeyValue, ProgressBars, Timeline) with
    CopilotKit's generative UI; the server lets `render_ui` through and tells the agent when to
    use it. Tested live: tables, checklists and stat tiles render in chat and survive a reload.
11. **Detail pages are real routes (2026-12-06).** `/detail/[type]?id=…` (mail, file, browser,
    review) or a small draft in the URL (compose, event, delegate), so a reload rebuilds the page
    from the workspace; the in-memory `/detail/[key]` bridge is gone.
12. **Browser forms (2026-12-06).** Snapshots also number controls inside public frames
    (refs like `2.5`, same submit approval), and a page the agent typed into stays open 2 hours
    idle instead of 30 minutes.
13. **Scheduled tasks instead of a calendar (2026-12-06).** Tasks can start later and repeat
    (daily, weekdays, weekly, monthly) in the user's time zone, DST-safe. The agent schedules
    reminders and routines from chat; the delegate form has When / Repeat; the Tasks tab has an
    "Upcoming" section. Each run notifies and the task goes back to "scheduled". Calendar items
    were dropped by decision; Google Calendar stays reachable through the agent's tools.
14. **Android and web visual pass (2026-12-06).** Every main screen checked on the Android emulator
    in dark and light, and on the web at 320 / 390 / 500 / 1280 px in both themes (Polypane +
    Playwright). Fixed: the chat box hiding behind the keyboard on Android; browser previews, the
    takeover console and PDFs failing when the server's `PUBLIC_API_URL` isn't the address the
    device uses (e.g. `localhost` on an emulator); the delegate form's text boxes overlapping
    the next field; cramped goal milestones; empty gaps under tool calls in chat; a full-width
    chat on desktop (now a centred column); no back button on web pages opened by URL; button
    text contrast (deeper blue in light, dark text on blue in dark); headings, names and keyboard
    access flagged by the accessibility check; wording ("1 page", "every day", the saved-result
    card, the compose "From" line).

## Pending

### Needs you
- **Check the v0.2.0 release run** in GitHub Actions (the release workflow hasn't been seen running
  on Linux yet) and **deploy** to https://openkitty.lairfrost.dev: the repo is private, so log the
  server in to ghcr.io once (`docker login ghcr.io`) or build the image there.
- **Bitwarden with a real vault:** add your API key and master password to `.env` and restart.
- **TinyFish `fetch_web`:** needs `TINYFISH_API_KEY` to try it against the live service.
- **Real phone test**, including larger system font sizes and signing in with the keyboard open.
- **Android release key** before giving the APK to anyone else (builds use the debug key).
- **CI minutes and storage** while the repo is private: options are keeping the APK build file
  for 1 day, skipping CI for docs-only pushes, and an `amd64`-only server image.

### Not checked yet
- **Voice mode** on a device (the emulator's mic is set to dictation here), the **review** and
  **event** screens (they need Google connected and an action to review), and the **finance**
  task flow end to end.

### Known limits
- **Browser forms:** "submit" is detected by form role and button words, so a script-only button
  outside a form with a neutral label ("Continue", "Done") won't ask first; frames on private or
  blank addresses are skipped; typed form data is lost after 2 idle hours.
- **Cards in chat** can't contain other cards (the app is on zod 4; CopilotKit's `child()` needs
  zod 3) and have no buttons that talk back to the agent.
- The **browser takeover console** is a light page in dark mode too.

### Cleanup / tech debt
- gluestack components are vendored under `components/ui` (excluded from lint); files whose
  upstream types fail on React 19.2 / TS 6 are marked `// @ts-nocheck`. NativeWind is on
  `5.0.0-preview.4` (what gluestack tested); migrate when NativeWind v5 is stable (`:root.dark`
  selectors change there).

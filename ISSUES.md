# Open issues (to triage together)

## 1. First-time login / sign-up is slow and hard to use (mobile)

- **Slow failure on the default server URL:** On first login the app tries the pre-filled server URL and takes 2–3 minutes to time out before saying it isn't working.
- **Fields hidden by the keyboard:** When entering new credentials (server URL, token, etc.), the text boxes sit behind the on-screen keyboard, so it's hard to see what you're typing. The form doesn't scroll or move up with the keyboard.

## 2. Layout overflow and misplaced elements (web + Android)

- **Android:** Content overflows off the edge of the screen.
- **Web app** (https://openkitty.lairfrost.dev/): Things aren't fully visible and elements are oddly placed (side chats included).
- User has screenshots to share.
- **Seen on web (side chat):** Bullet-list items in assistant replies collapse to a narrow column (~150px), a few words per line, inside an otherwise full-width bubble. A fix was already tried at `apps/mobile/src/assistant-response.tsx:14` (`listItem: { flex: 0, flexShrink: 1 }`) and it still breaks on the deployed web app.

**Fixed locally (2026-12-05, not deployed):**
- Markdown list items collapsed to a narrow column or overflowed the bubble. Fix: `assistant-response.tsx` `listItem` style. Verified on the live web page (applied by hand) and on an Android release build.
- The header had a fixed height, so at larger font sizes the Computer pill was covered and the "Side chat" label hidden. Fix: `App.tsx` uses `minHeight`. Verified on Android at font scale 1.3.
- The "Latest messages" pill stuck at the bottom. It's now an overlay and also rechecks on content and layout size changes (`chat.tsx`). Verified on Android.
- Still open: a full pass over the other screens, and a possible design-system migration (NativeWind + react-native-reusables).

## 3. Can't save website login credentials

- The app won't let you save credentials for logging into websites.
- **From the side chat:** The agent says it can't log into sites. The Settings vault only holds API secrets bound to a host, which get swapped into `api_request` headers. There's no browser session, no form filling, and no cookies; `watch_page` is public-only. `list_secrets` returned none saved. The user sees a "vault" in Settings and expects it to cover website logins, so the agent's answer comes across as contradictory.
- **Wanted:** A secure credential store the agent can use to log into websites through the browser.

## 4. Limit Tinyfish to web search + web fetch only (backend)

- The backend should expose only the Tinyfish **web search** and **web fetch** tools. Tinyfish's other API tools should not be available.

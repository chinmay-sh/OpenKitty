const key = "openkitty.session";
export type SavedSession = { token?: string; serverUrl?: string };

// shortcut: web keeps the token in localStorage (readable by scripts on this origin); the server can revoke it per device.
export async function loadSession(): Promise<SavedSession> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? "{}") as SavedSession;
  } catch {
    return {};
  }
}
export async function saveSession(session: SavedSession) {
  globalThis.localStorage?.setItem(key, JSON.stringify(session));
}

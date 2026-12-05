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

const prefPrefix = "openkitty.pref.";

/** Small per-device preferences (input modes, toggles), kept beside the session. */
export async function loadPreference(name: string): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(prefPrefix + name) ?? null;
  } catch {
    return null;
  }
}
export async function savePreference(name: string, value: string): Promise<void> {
  globalThis.localStorage?.setItem(prefPrefix + name, value);
}

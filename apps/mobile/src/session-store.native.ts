import * as SecureStore from "expo-secure-store";

const key = "openkitty.session";
export type SavedSession = { token?: string; serverUrl?: string };

/** Device session kept in the Android Keystore / iOS Keychain so the app stays signed in. */
export async function loadSession(): Promise<SavedSession> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(key)) ?? "{}") as SavedSession;
  } catch {
    return {};
  }
}
export async function saveSession(session: SavedSession) {
  await SecureStore.setItemAsync(key, JSON.stringify(session));
}

// SecureStore keys accept only alphanumerics, ".", "-" and "_", so preference
// names must stick to those characters to survive under this prefix.
const prefPrefix = "openkitty.pref.";

/** Small per-device preferences (input modes, toggles), kept beside the session. */
export async function loadPreference(name: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(prefPrefix + name);
  } catch {
    return null;
  }
}
export async function savePreference(name: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(prefPrefix + name, value);
}

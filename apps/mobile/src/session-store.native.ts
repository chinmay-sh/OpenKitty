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

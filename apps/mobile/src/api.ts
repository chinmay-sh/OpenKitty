import { Platform } from "react-native";
import { readApiPayload } from "./api-response";

// The web app served by the API itself (Docker, tunnels) talks to its own origin;
// the Expo dev server on :8081 talks to a local API.
const sameOrigin =
  Platform.OS === "web" && typeof location !== "undefined" && location.port !== "8081"
    ? location.origin
    : undefined;
export const DEFAULT_API_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  sameOrigin ||
  (Platform.OS === "android" ? "http://10.0.2.2:8787" : "http://localhost:8787")
).replace(/\/$/, "");
/** Live binding: importers read the current server, which the sign-in screen can change. */
export let API_URL = DEFAULT_API_URL;
export function setApiUrl(url: string) {
  API_URL = url.trim().replace(/\/+$/, "") || DEFAULT_API_URL;
}

export class FuseApi {
  constructor(
    readonly token: string,
    private readonly onUnauthorized?: () => void,
  ) {}
  async request<T>(path: string, body?: unknown, method?: string): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
    // A revoked or expired device session sends the app back to sign-in.
    if (response.status === 401) this.onUnauthorized?.();
    const payload = await readApiPayload<T>(response);
    return payload;
  }
  url(path: string) {
    return path.startsWith("http") ? path : `${API_URL}${path}`;
  }
}

const deviceName = { android: "Android phone", ios: "iPhone", web: "Web browser" }[
  Platform.OS as string
];
export async function createSession(
  accessKey?: string,
): Promise<{ token: string; mode: "sample" | "live" }> {
  const response = await fetch(`${API_URL}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accessKey, deviceName: deviceName ?? Platform.OS }),
  });
  const payload = await readApiPayload<{ token: string; mode: "sample" | "live" }>(
    response,
    "Could not open your workspace.",
  );
  return payload;
}

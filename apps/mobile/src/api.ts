import { Platform } from "react-native";
import { readApiPayload } from "./api-response";
import { normalizeServerUrl } from "./server-url";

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
  API_URL = normalizeServerUrl(url) || DEFAULT_API_URL;
}

/**
 * React Native's Android HTTP client has no timeouts, so an unreachable address hangs for minutes.
 * Sign-in calls give up after `ms` with a message that points at the address.
 */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new Error(
      controller.signal.aborted
        ? `${API_URL} didn't answer within ${ms / 1000} seconds. Check the server address.`
        : `Couldn't reach ${API_URL}. Check the server address and your connection.`,
    );
  } finally {
    clearTimeout(timer);
  }
}
/** True when the saved device session is still accepted by the server. */
export async function checkSession(token: string) {
  const response = await fetchWithTimeout(
    `${API_URL}/api/sessions`,
    { headers: { Authorization: `Bearer ${token}` } },
    30000,
  ).catch(() => undefined);
  return !!response?.ok;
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
    if (!path.startsWith("http")) return `${API_URL}${path}`;
    // Signed links carry the server's PUBLIC_API_URL, which may not be the address this device
    // uses (an emulator, or a phone on Wi-Fi when it says localhost). The signature covers only
    // the path, so send the server's own links to the address the app already talks to.
    try {
      const link = new URL(path);
      if (link.pathname.startsWith("/api/")) return `${API_URL}${link.pathname}${link.search}`;
    } catch {}
    return path;
  }
}

const deviceName = { android: "Android phone", ios: "iPhone", web: "Web browser" }[
  Platform.OS as string
];
export async function createSession(
  accessKey?: string,
): Promise<{ token: string; mode: "sample" | "live" }> {
  // The health check catches a wrong address within 30 s; opening the workspace itself can take
  // longer on first run (the server prepares the sample workspace and the agent).
  const health = await fetchWithTimeout(`${API_URL}/api/health`, {}, 30000);
  if (!health.ok) throw new Error(`${API_URL} doesn't look like an OpenKitty server.`);
  const response = await fetchWithTimeout(
    `${API_URL}/api/session`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessKey, deviceName: deviceName ?? Platform.OS }),
    },
    60000,
  );
  const payload = await readApiPayload<{ token: string; mode: "sample" | "live" }>(
    response,
    "Could not open your workspace.",
  );
  return payload;
}

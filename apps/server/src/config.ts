import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";

/** .env keys whose file value loses to a different value already set in the environment. */
export function shadowedEnvKeys(
  file: Record<string, string | undefined>,
  env: Record<string, string | undefined> = process.env,
): string[] {
  return Object.keys(file).filter((key) => env[key] !== undefined && env[key] !== file[key]);
}

if (existsSync(".env")) {
  // loadEnvFile never overrides existing variables. A stale shell or system-wide value
  // (for example OPENAI_API_KEY) would otherwise silently replace the .env setting.
  const shadowed = shadowedEnvKeys(parseEnv(readFileSync(".env", "utf8")));
  process.loadEnvFile(".env");
  if (shadowed.length)
    console.warn(
      `[OpenKitty] Using ${shadowed.join(", ")} from the environment instead of .env. ` +
        (shadowed.length === 1
          ? "Unset it to use the .env value."
          : "Unset them to use the .env values."),
    );
}
// Self-hosted: CopilotKit SDK telemetry is off unless explicitly enabled. Config loads before runtime imports.
process.env.COPILOTKIT_TELEMETRY_DISABLED ??= "true";
process.env.DO_NOT_TRACK ??= "1";

export interface Config {
  mode: "sample" | "live";
  port: number;
  host: string;
  publicUrl: string;
  dataDir: string;
  databaseUrl?: string;
  accessKey?: string;
  /** Set when the access key was generated and saved here because none was configured. */
  accessKeyFile?: string;
  encryptionKey?: string;
  model?: string;
  jevMode?: "off" | "sample" | "live";
  typesafeApiKey?: string;
  jevModel?: string;
  agentBackend: "sample" | "model" | "agui";
  agentUrl?: string;
  agentToken?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleRedirectUri: string;
  workerUrl?: string;
  workerToken?: string;
  /** An external Bitwarden CLI local API (`bw serve`), read for website logins. */
  bitwardenUrl?: string;
  /** Bitwarden login the server runs the CLI with itself (cloud unless serverUrl is set). */
  bitwarden?: { clientId: string; clientSecret: string; password: string; serverUrl?: string };
  /** Closed browser sessions unused this many days are deleted; 0 keeps them. Default 14. */
  browserRetentionDays?: number;
  taskWorkerEnabled?: boolean;
  webSearchEnabled?: boolean;
  computerEnabled?: boolean;
  computerImage?: string;
  /** Docker computer networking: none, only the allowlist proxy, or the full internet. */
  computerInternet?: "off" | "allowlist" | "full";
  /** Set at startup for an install whose computers were named before the rename. */
  computerLegacyNames?: boolean;
  computerDeploymentId?: string;
  computerProvider?: ComputerProvider;
  computerE2bTemplate?: string;
  e2bApiKey?: string;
  allowedOrigins: string[];
  trustProxy?: boolean;
  /** Exported Expo web app served at / (set in the Docker image). */
  webDir?: string;
}

export type ComputerProvider = "docker" | "e2b-desktop";

/** Pinned so live rankings do not shift when TypeSafe moves the `jev-latest` alias. */
export const defaultJevModel = "jev-1.13.0";

export function required(name: string, message: string, value = process.env[name]): string {
  if (!value?.trim()) throw new Error(message);
  return value.trim();
}

/** Accept a full worker URL, or host:port from a platform that omits the scheme. */
export function browserWorkerUrl(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.includes("://") ? trimmed : `http://${trimmed}`;
}

/** The data directory when DATA_DIR is unset, relative to the working directory. */
export const defaultDataDir = ".openkitty";

/** Reads a private secret file, creating it first (mode 0600) when it does not exist. */
export function readOrCreateSecret(path: string, create: () => string): string {
  if (existsSync(path)) return readFileSync(path, "utf8").trim();
  mkdirSync(resolve(path, ".."), { recursive: true, mode: 0o700 });
  const value = create();
  try {
    writeFileSync(path, value, { mode: 0o600, flag: "wx" });
    return value;
  } catch (error) {
    // Another process created it first; use its value.
    if (error instanceof Error && "code" in error && error.code === "EEXIST")
      return readFileSync(path, "utf8").trim();
    throw error;
  }
}

/** The access key from OPENKITTY_ACCESS_KEY, else from the OpenFuse name it replaces. */
export function accessKeyFromEnv(env: Record<string, string | undefined> = process.env) {
  return env.OPENKITTY_ACCESS_KEY || env.OPENFUSE_ACCESS_KEY;
}

// Provider SDKs retry transient failures before the response starts, with
// exponential backoff: OpenAI and Anthropic retry HTTP 408, 409, 429, 5xx and
// connection errors and honor retry-after; Gemini retries 408, 429, 500, 502,
// 503 and 504. Other 4xx responses such as 400, 401 and 403 fail on the first
// attempt, and a stream that fails after it starts is not retried. External
// writes never re-fire here: they are dispatched outside the model loop through
// reviewed, idempotency-keyed actions.
export const MODEL_MAX_RETRIES = 2;
export function readConfig(): Config {
  const mode = process.env.WORKSPACE_MODE ?? "sample";
  if (mode !== "sample" && mode !== "live")
    throw new Error("WORKSPACE_MODE must be sample or live");
  const backend = process.env.AGENT_BACKEND ?? (mode === "sample" ? "sample" : "model");
  if (backend !== "sample" && backend !== "model" && backend !== "agui")
    throw new Error("AGENT_BACKEND must be sample, model or agui");
  if (mode === "live" && backend === "sample")
    throw new Error("Live workspaces cannot use the sample agent");
  const jevMode = process.env.JEV_MODE ?? "off";
  if (jevMode !== "off" && jevMode !== "sample" && jevMode !== "live")
    throw new Error("JEV_MODE must be off, sample or live");
  const typesafeApiKey = process.env.TYPESAFE_API_KEY?.trim();
  if (jevMode === "live" && !typesafeApiKey)
    throw new Error("JEV_MODE=live requires a nonblank TYPESAFE_API_KEY");
  const computerProvider = process.env.COMPUTER_PROVIDER?.trim() || "docker";
  if (computerProvider !== "docker" && computerProvider !== "e2b-desktop")
    throw new Error("COMPUTER_PROVIDER must be docker or e2b-desktop");
  const computerInternet = process.env.COMPUTER_INTERNET?.trim() || "off";
  if (computerInternet !== "off" && computerInternet !== "allowlist" && computerInternet !== "full")
    throw new Error("COMPUTER_INTERNET must be off, allowlist or full");
  const browserRetentionDays = Number(process.env.BROWSER_SESSION_RETENTION_DAYS?.trim() || 14);
  if (!Number.isInteger(browserRetentionDays) || browserRetentionDays < 0)
    throw new Error("BROWSER_SESSION_RETENTION_DAYS must be a whole number of days (0 keeps them)");
  const e2bApiKey = process.env.E2B_API_KEY?.trim();
  if (process.env.COMPUTER_ENABLED === "true" && computerProvider === "e2b-desktop") {
    if (!e2bApiKey)
      throw new Error("COMPUTER_PROVIDER=e2b-desktop requires a nonblank E2B_API_KEY");
    // Sandboxes are matched by metadata across the whole E2B team, and every default
    // install would otherwise derive the same deployment label from localhost:8787.
    if (!process.env.COMPUTER_DEPLOYMENT_ID?.trim())
      throw new Error(
        "COMPUTER_PROVIDER=e2b-desktop requires a unique COMPUTER_DEPLOYMENT_ID, e.g. from `openssl rand -hex 12`",
      );
  }
  const port = Number(process.env.PORT ?? 8787);
  const publicUrl = process.env.PUBLIC_API_URL ?? `http://localhost:${port}`;
  const config: Config = {
    mode,
    port,
    host: process.env.HOST ?? "127.0.0.1",
    publicUrl,
    dataDir: resolve(process.env.DATA_DIR ?? defaultDataDir),
    databaseUrl: process.env.DATABASE_URL,
    accessKey: accessKeyFromEnv(),
    encryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
    model: process.env.MODEL,
    jevMode,
    typesafeApiKey,
    jevModel: process.env.JEV_MODEL?.trim() || defaultJevModel,
    agentBackend: backend,
    agentUrl: process.env.AGENT_URL,
    agentToken: process.env.AGENT_TOKEN,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    googleRedirectUri: `${publicUrl}/api/google/callback`,
    workerUrl: browserWorkerUrl(process.env.BROWSER_WORKER_URL),
    workerToken: process.env.WORKER_TOKEN,
    bitwardenUrl: process.env.BITWARDEN_SERVE_URL?.trim() || undefined,
    bitwarden:
      process.env.BW_CLIENTID?.trim() &&
      process.env.BW_CLIENTSECRET?.trim() &&
      process.env.BW_PASSWORD
        ? {
            clientId: process.env.BW_CLIENTID.trim(),
            clientSecret: process.env.BW_CLIENTSECRET.trim(),
            password: process.env.BW_PASSWORD,
            serverUrl: process.env.BW_SERVER_URL?.trim() || undefined,
          }
        : undefined,
    browserRetentionDays,
    taskWorkerEnabled: process.env.TASK_WORKER_ENABLED !== "false",
    webSearchEnabled: process.env.WEB_SEARCH_ENABLED !== "false",
    computerEnabled: process.env.COMPUTER_ENABLED === "true",
    computerImage: process.env.COMPUTER_IMAGE,
    computerInternet,
    // A blank line from .env is unset; otherwise every such install would share one name.
    computerDeploymentId: process.env.COMPUTER_DEPLOYMENT_ID?.trim() || undefined,
    computerProvider,
    computerE2bTemplate: process.env.COMPUTER_E2B_TEMPLATE?.trim() || "desktop",
    e2bApiKey,
    allowedOrigins: (
      process.env.ALLOWED_ORIGINS ?? "http://localhost:8081,http://127.0.0.1:8081"
    ).split(","),
    // Only trust X-Forwarded-For/X-Real-IP when the deployment is known to sit
    // behind a proxy that sets them; otherwise a direct caller can spoof them.
    trustProxy: process.env.TRUST_PROXY === "true",
    webDir: process.env.WEB_DIR?.trim() || undefined,
  };
  // Zero-config live mode (e.g. a bare `docker compose up`): generate missing secrets once and
  // keep them in DATA_DIR so they survive restarts. Explicitly configured values always win.
  if (mode === "live") {
    if (!config.accessKey) {
      config.accessKeyFile = join(config.dataDir, "access-key");
      config.accessKey = readOrCreateSecret(config.accessKeyFile, () =>
        randomBytes(24).toString("base64url"),
      );
    }
    config.encryptionKey ||= readOrCreateSecret(join(config.dataDir, "token-encryption-key"), () =>
      randomBytes(32).toString("base64"),
    );
  }
  if (
    mode === "live" &&
    (!config.accessKey || config.accessKey.length < 24 || !config.encryptionKey)
  )
    throw new Error(
      "Live mode requires OPENKITTY_ACCESS_KEY (24+ characters) and TOKEN_ENCRYPTION_KEY (32-byte base64)",
    );
  if (mode === "sample" && !["127.0.0.1", "localhost", "::1"].includes(config.host))
    throw new Error("Sample workspace is local-only. HOST must be a loopback address.");
  return config;
}

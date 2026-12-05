// Adapted from replit/amuse (Apache-2.0): lib/vault.ts.
import { randomBytes, randomUUID } from "node:crypto";
import { decryptSecret, encryptSecret } from "../../../packages/integrations/src/vault.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

export const placeholderPrefix = "okitty_sur_";
const placeholderPattern = /okitty_sur_[0-9a-f]{24}/g;

interface StoredSecret {
  id: string;
  label: string;
  host: string;
  placeholder: string;
  secret: string; // encrypted envelope
  createdAt: string;
}
export type VaultEntry = Omit<StoredSecret, "secret">;

/** A bare hostname from a URL or host string, or null when it is not a public-looking name. */
export function normalizeHost(value?: string | null): string | null {
  if (!value) return null;
  let host = String(value).trim().toLowerCase();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return null;
  }
  host = (host.split("/")[0] ?? "").split(":")[0]?.replace(/\.$/, "") ?? "";
  return /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(host) ? host : null;
}

// A key labelled for a well-known service may only be bound to that service's API host.
const serviceHosts: Record<string, string> = {
  github: "api.github.com",
  openai: "api.openai.com",
  notion: "api.notion.com",
  slack: "slack.com",
  stripe: "api.stripe.com",
  google: "googleapis.com",
  linear: "api.linear.app",
  todoist: "api.todoist.com",
  airtable: "api.airtable.com",
  trello: "api.trello.com",
};
export function credentialDestination(label: string, host: string): string {
  const destination = normalizeHost(host);
  if (!destination) throw new AppError("Enter the exact API host, e.g. api.github.com", 422);
  for (const [service, official] of Object.entries(serviceHosts))
    if (
      new RegExp(`\\b${service}\\b`, "i").test(label) &&
      destination !== official &&
      !destination.endsWith(`.${official}`)
    )
      throw new AppError(`${service} credentials must use ${official}, not ${destination}`, 422);
  return destination;
}

export const isAuthHeader = (name: string) =>
  /^(authorization|proxy-authorization|x-api-key|api-key|apikey|x-auth-token|x-access-token)$/i.test(
    name,
  );
const authHeaderText = (value: string) =>
  /^Basic /i.test(value) ? Buffer.from(value.slice(6), "base64").toString("utf8") : value;

/** Replaces the secret in plain, URL-encoded, form-encoded and base64 forms. */
export function redactSecretForms(text: string, secret: string, replacement: string): string {
  if (!secret) return text;
  const encoded = encodeURIComponent(secret);
  let out = text.replace(/[A-Za-z0-9+/_-]{8,}={0,2}/g, (candidate) =>
    Buffer.from(candidate, "base64").toString("utf8").includes(secret) ? replacement : candidate,
  );
  for (const form of new Set([
    secret,
    encoded,
    encoded.replace(/%[0-9A-F]{2}/g, (s) => s.toLowerCase()),
    new URLSearchParams({ s: secret }).toString().slice(2),
    Buffer.from(secret).toString("base64"),
    Buffer.from(secret).toString("base64url"),
  ]))
    out = out.split(form).join(replacement);
  return out;
}

export class Vault {
  constructor(
    private readonly store: Store,
    private readonly encryptionKey?: string,
  ) {}

  private key() {
    if (!this.encryptionKey)
      throw new AppError("Set TOKEN_ENCRYPTION_KEY on the server to use the vault", 409);
    return this.encryptionKey;
  }

  async list(owner: string): Promise<VaultEntry[]> {
    const rows = await this.store.list<StoredSecret>(owner, "vault");
    return rows.map(({ secret: _secret, ...entry }) => entry);
  }

  /** Saving requires echoing the exact destination host, so a typo cannot bind a key elsewhere. */
  async add(
    owner: string,
    input: { label: string; secret: string; host: string; confirmedHost: string },
  ): Promise<VaultEntry> {
    const host = credentialDestination(input.label, input.host);
    if (input.confirmedHost.trim().toLowerCase() !== host)
      throw new AppError(`Confirm the exact destination host: ${host}`, 422);
    const entry: StoredSecret = {
      id: randomUUID(),
      label: input.label.trim(),
      host,
      placeholder: placeholderPrefix + randomBytes(12).toString("hex"),
      secret: encryptSecret(input.secret, this.key()),
      createdAt: new Date().toISOString(),
    };
    await this.store.put(owner, "vault", entry);
    const { secret: _secret, ...visible } = entry;
    return visible;
  }

  async remove(owner: string, id: string) {
    if (!(await this.store.take(owner, "vault", id))) throw new AppError("Secret not found", 404);
  }

  private async secrets(owner: string) {
    const rows = await this.store.list<StoredSecret>(owner, "vault");
    if (!rows.length) return [];
    const key = this.key();
    return rows.map((row) => ({ ...row, secret: decryptSecret(row.secret, key) }));
  }

  /**
   * Resolves stand-in tokens for one outgoing request. Tokens may appear only in auth headers
   * and only for the host the secret is bound to; the request must use HTTPS.
   */
  async prepareRequest(
    owner: string,
    request: { url: string; headers?: Record<string, string>; body?: string },
  ) {
    const url = new URL(request.url);
    if (url.protocol !== "https:") throw new AppError("Requests with secrets must use HTTPS", 422);
    if (request.url.includes(placeholderPrefix) || request.body?.includes(placeholderPrefix))
      throw new AppError("Secret tokens may only be placed in authentication headers", 422);
    const host = normalizeHost(url.hostname);
    const secrets = await this.secrets(owner);
    const used: typeof secrets = [];
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(request.headers ?? {})) {
      const text = authHeaderText(value);
      if (!text.includes(placeholderPrefix)) {
        headers[name] = value;
        continue;
      }
      if (!isAuthHeader(name))
        throw new AppError("Secret tokens may only be placed in authentication headers", 422);
      const resolved = text.replace(placeholderPattern, (token) => {
        const secret = secrets.find((entry) => entry.placeholder === token);
        if (!secret) throw new AppError("Unknown secret token", 422);
        if (secret.host !== host)
          throw new AppError(`“${secret.label}” may only be sent to ${secret.host}`, 403);
        used.push(secret);
        return secret.secret;
      });
      headers[name] = /^Basic /i.test(value)
        ? `Basic ${Buffer.from(resolved).toString("base64")}`
        : resolved;
    }
    if (!used.length)
      throw new AppError(
        "api_request needs a secret token from list_secrets in an auth header",
        422,
      );
    return {
      headers,
      redact: (text: string) =>
        used.reduce((out, entry) => redactSecretForms(out, entry.secret, entry.placeholder), text),
    };
  }
}

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "../../../packages/integrations/src/vault.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";
import { normalizeHost, redactSecretForms } from "./vault.ts";

interface StoredLogin {
  id: string;
  label: string;
  origin: string;
  loginUrl: string;
  username: string;
  password: string; // encrypted envelope
  alwaysAllow: boolean;
  createdAt: string;
  lastUsedAt?: string;
}
export type LoginEntry = Omit<StoredLogin, "password"> & { source: "saved" | "bitwarden" };
export interface LoginRequest {
  id: string;
  /** A sign-in with a saved login, or a submit-like click in the agent browser. */
  kind: "login" | "submit";
  /** The login id, or `submit:<origin>` for clicks. */
  loginId: string;
  label: string;
  origin: string;
  threadId?: string;
  taskId?: string;
  status: "awaiting_review" | "approved" | "denied" | "used" | "closed";
  createdAt: string;
  expiresAt: string;
}
export type LoginScope = { threadId: string } | { taskId: string };
export type LoginFill = { origins: string[]; username: string; password: string };
export interface SignInDeps {
  notify: (title: string, body: string, key: string, taskId?: string) => Promise<void>;
  open: (
    url: string,
    fill: LoginFill,
  ) => Promise<{
    sessionId: string;
    url: string;
    title: string;
    text: string;
    truncated: boolean;
    passwordFieldVisible: boolean;
  }>;
}

const bitwardenPrefix = "bw_";
const submitPrefix = "submit:";
const requestTtlMs = 30 * 60 * 1000;

/** The https origin and first page for a host or URL the owner typed. */
export function loginSite(site: string) {
  const raw = site.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new AppError("Enter the site's address, e.g. linkedin.com", 422);
  }
  const host = normalizeHost(url.hostname);
  if (url.protocol !== "https:" || url.port || !host)
    throw new AppError("Logins need a public https site without a port, e.g. linkedin.com", 422);
  const origin = `https://${host}`;
  return { host, origin, loginUrl: url.pathname === "/" && !url.search ? `${origin}/` : url.href };
}

/**
 * The exact origins a login may be typed on: its host and the same host with or without a
 * leading "www.". Other subdomains never match: they can host other people's content.
 */
export function loginOrigins(origin: string): string[] {
  const host = new URL(origin).hostname;
  return [origin, `https://${host.startsWith("www.") ? host.slice(4) : `www.${host}`}`];
}

const bwItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.number(),
  login: z
    .object({
      username: z.string().nullish(),
      password: z.string().nullish(),
      uris: z.array(z.object({ uri: z.string().nullish(), match: z.number().nullish() })).nullish(),
    })
    .nullish(),
});
type BwItem = z.infer<typeof bwItemSchema>;

/**
 * Reads logins from the Bitwarden CLI's local API (`bw serve`). Passwords stay on the server.
 * shortcut: the unlocked vault is shared by every account on this server; meant for single-user
 * installs, add an owner binding before offering it on shared servers.
 */
export class Bitwarden {
  constructor(
    private readonly baseUrl: string,
    /** Why the server's own Bitwarden client isn't ready (signing in, failed), if it runs one. */
    private readonly problem?: () => string | undefined,
  ) {}
  private async get(path: string) {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError(
        this.problem?.() ?? "Bitwarden is unreachable. Check that `bw serve` is running.",
        503,
      );
    }
    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      message?: string;
      data?: unknown;
    } | null;
    if (!response.ok || !body?.success)
      throw new AppError(
        /locked/i.test(body?.message ?? "")
          ? "Bitwarden is locked. Unlock it (bw unlock) and restart bw serve, or restart the server."
          : "Bitwarden could not be read.",
        503,
      );
    return body.data;
  }
  async items(): Promise<BwItem[]> {
    const data = z
      .object({ data: z.array(z.unknown()) })
      .parse(await this.get("/list/object/items"));
    return data.data.flatMap((item) => {
      const parsed = bwItemSchema.safeParse(item);
      return parsed.success && parsed.data.type === 1 ? [parsed.data] : [];
    });
  }
  async item(id: string): Promise<BwItem> {
    return bwItemSchema.parse(await this.get(`/object/item/${encodeURIComponent(id)}`));
  }
}

/** The first usable https site of a Bitwarden login, or null when it has none. */
function bitwardenSite(item: BwItem) {
  for (const { uri, match } of item.login?.uris ?? []) {
    if (!uri || match === 5) continue; // 5 = "never" match in Bitwarden
    try {
      return loginSite(uri);
    } catch {}
  }
  return null;
}

export class Logins {
  readonly bitwarden?: Bitwarden;
  constructor(
    private readonly store: Store,
    private readonly encryptionKey?: string,
    bitwardenUrl?: string,
    private readonly now: () => number = Date.now,
    bitwardenProblem?: () => string | undefined,
  ) {
    if (bitwardenUrl) this.bitwarden = new Bitwarden(bitwardenUrl, bitwardenProblem);
  }

  private key() {
    if (!this.encryptionKey)
      throw new AppError("Set TOKEN_ENCRYPTION_KEY on the server to save logins", 409);
    return this.encryptionKey;
  }
  private visible({ password: _password, ...entry }: StoredLogin): LoginEntry {
    return { ...entry, source: "saved" };
  }
  private async prefs(owner: string, id: string) {
    return this.store.get<{ id: string; alwaysAllow: boolean; lastUsedAt?: string }>(
      owner,
      "login-prefs",
      id,
    );
  }
  private async bitwardenEntry(owner: string, item: BwItem): Promise<LoginEntry | null> {
    const site = bitwardenSite(item);
    if (!site) return null;
    const prefs = await this.prefs(owner, bitwardenPrefix + item.id);
    return {
      id: bitwardenPrefix + item.id,
      label: item.name,
      origin: site.origin,
      loginUrl: site.loginUrl,
      username: item.login?.username ?? "",
      alwaysAllow: prefs?.alwaysAllow ?? false,
      createdAt: "",
      ...(prefs?.lastUsedAt ? { lastUsedAt: prefs.lastUsedAt } : {}),
      source: "bitwarden",
    };
  }

  async settings(owner: string) {
    const row = await this.store.get<{ alwaysAllowAll?: boolean; alwaysAllowSubmits?: boolean }>(
      owner,
      "settings",
      "logins",
    );
    return {
      alwaysAllowAll: row?.alwaysAllowAll === true,
      alwaysAllowSubmits: row?.alwaysAllowSubmits === true,
    };
  }
  async setSettings(
    owner: string,
    patch: { alwaysAllowAll?: boolean; alwaysAllowSubmits?: boolean },
  ) {
    const next = { ...(await this.settings(owner)), ...patch };
    await this.store.put(owner, "settings", { id: "logins", ...next });
    return next;
  }

  /** Saved logins plus Bitwarden's, and whether Bitwarden could be read. */
  async list(owner: string) {
    const saved = (await this.store.list<StoredLogin>(owner, "logins")).map((row) =>
      this.visible(row),
    );
    if (!this.bitwarden) return { logins: saved, bitwarden: { status: "off" as const } };
    try {
      const items = await this.bitwarden.items();
      const entries = await Promise.all(items.map((item) => this.bitwardenEntry(owner, item)));
      return {
        logins: [...saved, ...entries.filter((entry) => entry !== null)],
        bitwarden: { status: "ok" as const },
      };
    } catch (error) {
      return {
        logins: saved,
        bitwarden: {
          status: "unavailable" as const,
          error: error instanceof Error ? error.message : "Bitwarden could not be read.",
        },
      };
    }
  }

  async get(owner: string, id: string): Promise<LoginEntry> {
    if (id.startsWith(bitwardenPrefix)) {
      if (!this.bitwarden) throw new AppError("Login not found", 404);
      const entry = await this.bitwardenEntry(
        owner,
        await this.bitwarden.item(id.slice(bitwardenPrefix.length)),
      );
      if (!entry) throw new AppError("This Bitwarden item has no https website address", 422);
      return entry;
    }
    const row = await this.store.get<StoredLogin>(owner, "logins", id);
    if (!row) throw new AppError("Login not found", 404);
    return this.visible(row);
  }

  /** Saving requires echoing the exact host, so a typo cannot bind a password elsewhere. */
  async add(
    owner: string,
    input: {
      label: string;
      site: string;
      confirmedHost: string;
      username: string;
      password: string;
    },
  ): Promise<LoginEntry> {
    const site = loginSite(input.site);
    if (
      input.confirmedHost
        .trim()
        .toLowerCase()
        .replace(/^https:\/\//, "") !== site.host
    )
      throw new AppError(`Confirm the exact site: ${site.host}`, 422);
    const row: StoredLogin = {
      id: randomUUID(),
      label: input.label.trim(),
      origin: site.origin,
      loginUrl: site.loginUrl,
      username: input.username,
      password: encryptSecret(input.password, this.key()),
      alwaysAllow: false,
      createdAt: new Date(this.now()).toISOString(),
    };
    await this.store.put(owner, "logins", row);
    return this.visible(row);
  }

  async update(
    owner: string,
    id: string,
    patch: { label?: string; username?: string; password?: string; alwaysAllow?: boolean },
  ): Promise<LoginEntry> {
    if (id.startsWith(bitwardenPrefix)) {
      if (patch.label !== undefined || patch.username !== undefined || patch.password !== undefined)
        throw new AppError("Edit Bitwarden logins in Bitwarden", 422);
      await this.get(owner, id);
      const prefs = await this.prefs(owner, id);
      await this.store.put(owner, "login-prefs", {
        ...prefs,
        id,
        alwaysAllow: patch.alwaysAllow ?? prefs?.alwaysAllow ?? false,
      });
      return this.get(owner, id);
    }
    const row = await this.store.get<StoredLogin>(owner, "logins", id);
    if (!row) throw new AppError("Login not found", 404);
    const next: StoredLogin = {
      ...row,
      ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
      ...(patch.username !== undefined ? { username: patch.username } : {}),
      ...(patch.password !== undefined
        ? { password: encryptSecret(patch.password, this.key()) }
        : {}),
      ...(patch.alwaysAllow !== undefined ? { alwaysAllow: patch.alwaysAllow } : {}),
    };
    await this.store.put(owner, "logins", next);
    return this.visible(next);
  }

  async remove(owner: string, id: string) {
    if (id.startsWith(bitwardenPrefix))
      throw new AppError("Remove Bitwarden logins in Bitwarden", 422);
    if (!(await this.store.take(owner, "logins", id))) throw new AppError("Login not found", 404);
  }

  private async secret(owner: string, id: string) {
    if (id.startsWith(bitwardenPrefix)) {
      if (!this.bitwarden) throw new AppError("Login not found", 404);
      const item = await this.bitwarden.item(id.slice(bitwardenPrefix.length));
      if (!item.login?.password) throw new AppError("This Bitwarden item has no password", 422);
      return { username: item.login.username ?? "", password: item.login.password };
    }
    const row = await this.store.get<StoredLogin>(owner, "logins", id);
    if (!row) throw new AppError("Login not found", 404);
    return { username: row.username, password: decryptSecret(row.password, this.key()) };
  }

  private async markUsed(owner: string, id: string) {
    const lastUsedAt = new Date(this.now()).toISOString();
    if (id.startsWith(bitwardenPrefix)) {
      const prefs = await this.prefs(owner, id);
      await this.store.put(owner, "login-prefs", {
        alwaysAllow: false,
        ...prefs,
        id,
        lastUsedAt,
      });
    } else await this.store.compareAndSwap(owner, "logins", id, {}, { lastUsedAt });
  }

  async requests(owner: string): Promise<LoginRequest[]> {
    const now = this.now();
    return (await this.store.list<LoginRequest>(owner, "login-requests")).filter(
      (request) => request.status === "awaiting_review" && Date.parse(request.expiresAt) > now,
    );
  }

  async decide(
    owner: string,
    id: string,
    decision: "approve" | "deny",
    always?: "site" | "all",
  ): Promise<LoginRequest> {
    const request = await this.store.get<LoginRequest>(owner, "login-requests", id);
    if (!request) throw new AppError("Approval request not found", 404);
    if (request.status !== "awaiting_review" || Date.parse(request.expiresAt) <= this.now())
      throw new AppError("This request is no longer waiting for a decision", 409);
    const decided = await this.store.compareAndSwap<LoginRequest>(
      owner,
      "login-requests",
      id,
      { status: "awaiting_review" },
      { status: decision === "approve" ? "approved" : "denied" },
    );
    if (!decided) throw new AppError("This request was already decided", 409);
    const submit = request.kind === "submit";
    if (decision === "approve" && always === "site")
      if (submit) await this.setSubmitSite(owner, request.origin, true);
      else await this.update(owner, request.loginId, { alwaysAllow: true });
    if (decision === "approve" && always === "all")
      await this.setSettings(
        owner,
        submit ? { alwaysAllowSubmits: true } : { alwaysAllowAll: true },
      );
    return decided;
  }

  /**
   * One approval per use, shared by sign-ins and submit clicks. Returns null to go ahead, or what
   * to tell the agent instead: waiting for the owner, declined, or expired.
   */
  private async gate(
    owner: string,
    request: {
      kind: LoginRequest["kind"];
      key: string;
      label: string;
      origin: string;
      scope: LoginScope;
      allowed: boolean;
      what: string;
      retry: string;
    },
    notify: SignInDeps["notify"],
  ) {
    const inScope = (row: LoginRequest) =>
      row.loginId === request.key &&
      ("threadId" in request.scope
        ? row.threadId === request.scope.threadId
        : row.taskId === request.scope.taskId);
    const latest = (await this.store.list<LoginRequest>(owner, "login-requests"))
      .filter(inScope)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const take = (from: LoginRequest["status"], to: LoginRequest["status"]) =>
      latest
        ? this.store.compareAndSwap(
            owner,
            "login-requests",
            latest.id,
            { status: from },
            { status: to },
          )
        : Promise.resolve(null);
    if (latest?.status === "approved" && (await take("approved", "used"))) return null;
    if (latest?.status === "denied" && (await take("denied", "closed")))
      return {
        error: `The user declined ${request.what}. Do not ask again unless they request it.`,
      };
    if (
      latest?.status === "awaiting_review" &&
      Date.parse(latest.expiresAt) <= this.now() &&
      (await take("awaiting_review", "closed"))
    )
      return { error: `The approval for ${request.what} expired before the user decided.` };
    if (request.allowed) return null;
    let pending = latest?.status === "awaiting_review" ? latest : undefined;
    if (!pending) {
      const createdAt = this.now();
      pending = {
        id: randomUUID(),
        kind: request.kind,
        loginId: request.key,
        label: request.label,
        origin: request.origin,
        ...request.scope,
        status: "awaiting_review",
        createdAt: new Date(createdAt).toISOString(),
        expiresAt: new Date(createdAt + requestTtlMs).toISOString(),
      };
      await this.store.put(owner, "login-requests", pending);
      await notify(
        request.kind === "login" ? "Approve sign-in" : "Approve browser action",
        `The agent wants to ${request.kind === "login" ? "sign in to" : "click"} ${request.label} (${request.origin}).`,
        `login:${pending.id}`,
        "taskId" in request.scope ? request.scope.taskId : undefined,
      );
    }
    return {
      status: "waiting_approval" as const,
      requestId: pending.id,
      message: `Waiting for the user to approve ${request.what} in the app. Call ${request.retry} again once they have approved.`,
    };
  }

  /**
   * Runs one browser action. A click the worker marks as submit-like (send, apply, buy, ...) runs
   * only after the owner approves it, unless they always allow submits on that site or everywhere.
   */
  async browserAct<T extends object>(
    owner: string,
    scope: LoginScope,
    deps: {
      notify: SignInDeps["notify"];
      act: (allowSubmit: boolean) => Promise<T | { needsApproval: { name: string; url: string } }>;
    },
  ) {
    const first = await deps.act(false);
    if (!("needsApproval" in first)) return first;
    const { name, url } = first.needsApproval;
    const origin = new URL(url).origin;
    const key = `${submitPrefix}${origin}`;
    const gate = await this.gate(
      owner,
      {
        kind: "submit",
        key,
        label: `“${name || "a submit button"}”`,
        origin,
        scope,
        allowed:
          (await this.prefs(owner, key))?.alwaysAllow === true ||
          (await this.settings(owner)).alwaysAllowSubmits,
        what: `clicking “${name}” on ${origin}`,
        retry: "browser_act",
      },
      deps.notify,
    );
    if (gate) return gate;
    const second = await deps.act(true);
    if ("needsApproval" in second) throw new AppError("The page asked for approval again", 409);
    return second;
  }

  /** Sites where the owner always allows submit-like clicks. */
  async submitSites(owner: string) {
    return (await this.store.list<{ id: string; alwaysAllow?: boolean }>(owner, "login-prefs"))
      .filter((row) => row.id.startsWith(submitPrefix) && row.alwaysAllow)
      .map((row) => row.id.slice(submitPrefix.length));
  }
  async setSubmitSite(owner: string, origin: string, alwaysAllow: boolean) {
    const site = new URL(origin).origin;
    await this.store.put(owner, "login-prefs", { id: submitPrefix + site, alwaysAllow });
    return { origin: site, alwaysAllow };
  }

  /**
   * Signs in with a login on its own site, asking the owner first unless they always allow it.
   * The model only ever passes the login id; the result never contains the password.
   */
  async signIn(
    owner: string,
    input: { loginId: string; url?: string; scope: LoginScope },
    deps: SignInDeps,
  ) {
    const login = await this.get(owner, input.loginId);
    const origins = loginOrigins(login.origin);
    let url = login.loginUrl;
    if (input.url) {
      let parsed: URL;
      try {
        parsed = new URL(input.url);
      } catch {
        throw new AppError("The sign-in address is not a valid URL", 422);
      }
      if (!origins.includes(parsed.origin))
        throw new AppError(`“${login.label}” may only be used on ${login.origin}`, 403);
      url = parsed.href;
    }
    const gate = await this.gate(
      owner,
      {
        kind: "login",
        key: login.id,
        label: login.label,
        origin: login.origin,
        scope: input.scope,
        allowed: login.alwaysAllow || (await this.settings(owner)).alwaysAllowAll,
        what: `signing in to ${login.label}`,
        retry: "login_with",
      },
      deps.notify,
    );
    if (gate) return gate;
    const { username, password } = await this.secret(owner, login.id);
    let page: Awaited<ReturnType<SignInDeps["open"]>>;
    try {
      page = await deps.open(url, { origins, username, password });
    } catch (error) {
      // Worker errors are fixed strings; redact anyway so a secret can never surface here.
      throw new AppError(
        redactSecretForms(
          error instanceof Error ? error.message : "Sign-in failed",
          password,
          "[password]",
        ),
        502,
      );
    }
    await this.markUsed(owner, login.id);
    return {
      status: "signed_in" as const,
      sessionId: page.sessionId,
      url: page.url,
      title: redactSecretForms(page.title, password, "[password]"),
      text: redactSecretForms(page.text, password, "[password]"),
      truncated: page.truncated,
      signedIn: !page.passwordFieldVisible,
    };
  }
}

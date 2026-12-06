import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface BitwardenCliConfig {
  clientId: string;
  clientSecret: string;
  /** Master password: unlocks the vault. */
  password: string;
  /** Empty = Bitwarden cloud (US). EU cloud: https://vault.bitwarden.eu. Self-hosted: its URL. */
  serverUrl?: string;
  port: number;
  /** The Bitwarden CLI executable; "bw" from PATH by default. */
  command?: string;
  /** Wait between login attempts, in ms (default 5000). */
  retryDelay?: number;
}

/**
 * Runs the official Bitwarden CLI inside the server: logs in with a personal API key, unlocks
 * with the master password and serves the vault on 127.0.0.1 only, for website logins.
 * shortcut: if the CLI stops it stays stopped until the server restarts; add a restart with
 * backoff if that turns out to happen in practice.
 */
export class BitwardenCli {
  readonly url: string;
  private state: { kind: "starting" } | { kind: "ready" } | { kind: "failed"; error: string } = {
    kind: "starting",
  };
  private child?: ChildProcess;
  private sync?: NodeJS.Timeout;
  private dir?: string;
  private stopped = false;

  constructor(private readonly config: BitwardenCliConfig) {
    this.url = `http://127.0.0.1:${config.port}`;
  }

  /** Why Bitwarden can't be read right now, in words for the app; undefined once it is ready. */
  problem(): string | undefined {
    if (this.state.kind === "starting") return "Bitwarden is still signing in. Try again shortly.";
    if (this.state.kind === "failed") return `Bitwarden sign-in failed: ${this.state.error}`;
    return undefined;
  }

  async start() {
    try {
      // A fresh app-data folder each start: no "already logged in" state and nothing left behind.
      this.dir = await mkdtemp(join(tmpdir(), "openkitty-bw-"));
      // Only what the CLI needs; a private CA or a proxy for a self-hosted server passes through.
      const passed = ["NODE_EXTRA_CA_CERTS", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY"];
      const base = {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? this.dir,
        ...Object.fromEntries(
          passed.flatMap((key) => (process.env[key] ? [[key, process.env[key]]] : [])),
        ),
        BITWARDENCLI_APPDATA_DIR: this.dir,
        BW_NOINTERACTION: "true",
      };
      if (this.config.serverUrl) await this.run(["config", "server", this.config.serverUrl], base);
      // Retried: at startup the network, or a vault behind the same tunnel, may not be up yet.
      for (let attempt = 1; ; attempt++) {
        try {
          await this.run(["login", "--apikey"], {
            ...base,
            BW_CLIENTID: this.config.clientId,
            BW_CLIENTSECRET: this.config.clientSecret,
          });
          break;
        } catch (error) {
          if (attempt >= 6 || this.stopped) throw error;
          await new Promise((resolve) => setTimeout(resolve, this.config.retryDelay ?? 5000));
        }
      }
      const session = (
        await this.run(["unlock", "--passwordenv", "BW_PASSWORD", "--raw"], {
          ...base,
          BW_PASSWORD: this.config.password,
        })
      ).trim();
      if (!session) throw new Error("Bitwarden did not return a session.");
      if (this.stopped) return;
      this.child = spawn(
        this.config.command ?? "bw",
        ["serve", "--hostname", "127.0.0.1", "--port", String(this.config.port)],
        {
          env: { ...base, BW_SESSION: session },
          stdio: "ignore",
          shell: process.platform === "win32",
        },
      );
      this.child.on("exit", (code) => {
        if (!this.stopped)
          this.state = { kind: "failed", error: `the Bitwarden client stopped (exit ${code}).` };
      });
      await this.waitUntilServing();
      this.state = { kind: "ready" };
      console.log(
        `[OpenKitty] Bitwarden connected (${this.config.serverUrl || "Bitwarden cloud"}).`,
      );
      // bw serve reads its local copy only: pull changes from Bitwarden every 5 minutes.
      this.sync = setInterval(() => {
        void fetch(`${this.url}/sync`, {
          method: "POST",
          signal: AbortSignal.timeout(60_000),
        }).catch(() => {});
      }, 300_000);
      this.sync.unref();
    } catch (error) {
      this.state = { kind: "failed", error: this.clean(error) };
      console.error(`[OpenKitty] ${this.problem()}`);
    }
  }

  async stop() {
    this.stopped = true;
    if (this.sync) clearInterval(this.sync);
    this.child?.kill();
    if (this.dir) await rm(this.dir, { recursive: true, force: true }).catch(() => {});
  }

  private run(args: string[], env: NodeJS.ProcessEnv) {
    return new Promise<string>((resolve, reject) => {
      execFile(
        this.config.command ?? "bw",
        args,
        { env, timeout: 120_000, shell: process.platform === "win32" },
        (error, stdout, stderr) => {
          if (!error) return resolve(stdout);
          const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
          // The CLI notes creating its data folder on stderr first; the real error comes after.
          const said = `${stderr}\n${stdout}`
            .split("\n")
            .map((line) => line.trim())
            .filter((line) => line && !/^Could not find (dir|data file)/.test(line));
          reject(
            new Error(
              missing
                ? "the Bitwarden CLI (bw) is not installed on this server."
                : (said.at(-1) ?? error.message),
            ),
          );
        },
      );
    });
  }

  private async waitUntilServing() {
    for (let i = 0; i < 60; i++) {
      if (this.state.kind === "failed") throw new Error(this.state.error);
      const ok = await fetch(`${this.url}/status`, { signal: AbortSignal.timeout(2000) })
        .then((response) => response.ok)
        .catch(() => false);
      if (ok) return;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("the Bitwarden client did not start within a minute.");
  }

  /** One line, never containing the secrets. */
  private clean(error: unknown) {
    let text = (error instanceof Error ? error.message : String(error)).split("\n")[0] ?? "";
    for (const secret of [this.config.password, this.config.clientSecret])
      if (secret) text = text.split(secret).join("[hidden]");
    return text.slice(0, 300);
  }
}

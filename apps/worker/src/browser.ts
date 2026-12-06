import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright";
import {
  capturePdfDownload,
  MAX_DOWNLOAD_BYTES,
  type PdfDownload,
  readDownloadFailures,
} from "./downloads.ts";
import { describeElement, ELEMENT_SELECTOR, MAX_ELEMENTS, snapshotPage } from "./elements.ts";
import { WorkerError } from "./errors.ts";
import { validatePublicUrl } from "./network.ts";
import { startEgressProxy } from "./proxy.ts";

export interface Session {
  id: string;
  title: string;
  url: string;
  status: "active" | "closed" | "error";
  updatedAt: string;
}
type Running = {
  context: BrowserContext;
  page: Page;
  touched: number;
  /** The agent typed into this page: closing it when idle would lose the unsent form. */
  drafting?: boolean;
  pending: Set<Promise<void>>;
  downloadError?: boolean;
};
/** How many frames a snapshot looks into. */
const MAX_FRAMES = 8;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateSessionId(id: unknown): string {
  if (typeof id !== "string" || !SESSION_ID.test(id))
    throw new WorkerError("INVALID_SESSION", "A valid UUID session ID is required.");
  return id.toLowerCase();
}

export async function createBrowserManager(
  options: {
    dataDir: string;
    maxSessions?: number;
    idleTimeoutMs?: number;
  },
  createProxy = startEgressProxy,
) {
  const { dataDir, maxSessions = 3, idleTimeoutMs = 30 * 60_000 } = options;
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const sessions = new Map<string, Session>();
  const running = new Map<string, Running>();
  const queues = new Map<string, Promise<unknown>>();
  const proxy = await createProxy();
  for (const id of await readdir(dataDir)) {
    if (!SESSION_ID.test(id)) continue;
    try {
      const stored = JSON.parse(
        await readFile(join(dataDir, id, "session.json"), "utf8"),
      ) as Session;
      sessions.set(id, { ...stored, id, status: "closed" });
    } catch {
      /* An incomplete first launch has no session metadata to restore. */
    }
    if (sessions.has(id)) await readDownloadFailures(join(dataDir, id), true);
  }
  const directory = (id: string) => join(dataDir, validateSessionId(id));
  async function persist(session: Session) {
    const path = join(directory(session.id), "session.json");
    await writeFile(`${path}.tmp`, JSON.stringify(session), { mode: 0o600 });
    await rename(`${path}.tmp`, path);
  }
  async function serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = queues.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(fn);
    queues.set(id, next);
    try {
      return await next;
    } finally {
      if (queues.get(id) === next) queues.delete(id);
    }
  }
  function active(id: string) {
    const value = running.get(id);
    if (!value || value.page.isClosed())
      throw new WorkerError(
        "SESSION_CLOSED",
        "Open this browser session before using its console.",
        409,
      );
    value.touched = Date.now();
    return value;
  }
  async function refresh(id: string) {
    const instance = active(id);
    if (instance.page.url() !== "about:blank") await validatePublicUrl(instance.page.url());
    const session: Session = {
      id,
      title: (await instance.page.title()).slice(0, 300),
      url: instance.page.url(),
      status: "active",
      updatedAt: new Date().toISOString(),
    };
    sessions.set(id, session);
    await persist(session);
    return session;
  }
  async function downloads(id: string): Promise<PdfDownload[]> {
    if (!sessions.has(id))
      throw new WorkerError("SESSION_NOT_FOUND", "Browser session not found.", 404);
    const folder = join(directory(id), "downloads");
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const list: PdfDownload[] = [];
    for (const name of await readdir(folder)) {
      if (!name.endsWith(".json")) continue;
      const item = JSON.parse(await readFile(join(folder, name), "utf8")) as PdfDownload;
      list.push(item);
    }
    return list;
  }
  async function navigate(id: string, url: string) {
    const target = await validatePublicUrl(url);
    const instance = active(id);
    const { page } = instance;
    instance.drafting = false; // leaving the page drops its form anyway
    try {
      await page.goto(target.url.href, { waitUntil: "domcontentloaded", timeout: 20_000 });
      // Chromium can follow redirects outside Playwright's initial route hook.
      // The proxy blocks those sockets, but its 403 is still an HTTP response:
      // validate the final location so the API does not report it as success.
      await validatePublicUrl(page.url());
    } catch (error) {
      if (error instanceof WorkerError && error.code === "BLOCKED_URL") {
        await page.goto("about:blank", { timeout: 5000 });
      }
      // A successful attachment intentionally aborts page navigation.
      if (!(error instanceof Error && /Download is starting/.test(error.message))) {
        throw new WorkerError(
          "NAVIGATION_FAILED",
          "The page could not be loaded. It may be unreachable or contain a blocked destination.",
          502,
        );
      }
    }
    return refresh(id);
  }
  async function snapshot(id: string) {
    const { page } = active(id);
    await validatePublicUrl(page.url());
    // Evaluation is fixed by the worker; callers cannot inject JavaScript.
    const run = (prefix: string, limit: number) =>
      `(${snapshotPage.toString()})(${describeElement.toString()}, ${JSON.stringify(ELEMENT_SELECTOR)}, ${limit}, ${JSON.stringify(prefix)})`;
    const result = (await page.evaluate(run("", MAX_ELEMENTS))) as ReturnType<typeof snapshotPage>;
    await validatePublicUrl(result.url);
    // Controls inside public frames (sign-in and payment widgets) get refs like "2.5".
    let room = MAX_ELEMENTS - result.elements.length;
    const frames = page.frames().filter((frame) => frame !== page.mainFrame());
    for (const [index, frame] of frames.slice(0, MAX_FRAMES).entries()) {
      if (room <= 0) break;
      try {
        await validatePublicUrl(frame.url());
        const inner = (await frame.evaluate(run(`${index + 1}.`, room))) as ReturnType<
          typeof snapshotPage
        >;
        result.elements.push(...inner.elements);
        result.moreElements ||= inner.moreElements;
        room -= inner.elements.length;
        if (inner.text.trim())
          result.text += `\n\n[Frame ${index + 1}: ${inner.url}]\n${inner.text.slice(0, 5000)}`;
      } catch {
        // A private, blank or detached frame: leave it out.
      }
    }
    await refresh(id);
    return result;
  }
  async function closeSession(id: string) {
    const instance = running.get(id);
    const stored = sessions.get(id);
    if (!stored) throw new WorkerError("SESSION_NOT_FOUND", "Browser session not found.", 404);
    if (instance) {
      try {
        await instance.context.storageState({ path: join(directory(id), "storage.json") });
      } catch {
        // Cookie persistence is best-effort during teardown. A crashed or
        // unreachable browser must still release its context and session slot.
      }
      await instance.context.close().catch(() => {});
      await Promise.allSettled(instance.pending);
      running.delete(id);
    }
    const result: Session = { ...stored, status: "closed", updatedAt: new Date().toISOString() };
    sessions.set(id, result);
    await persist(result);
    return result;
  }
  /** Removes a profile and its record. `onlyClosed` refuses a running session instead of closing it. */
  async function deleteSession(id: string, onlyClosed = false) {
    if (running.has(id)) {
      if (onlyClosed) throw new WorkerError("SESSION_ACTIVE", "This browser session is open.", 409);
      await closeSession(id);
    }
    sessions.delete(id);
    await rm(directory(id), { recursive: true, force: true });
    return { id, deleted: true };
  }
  async function createSession(id: string, url: string) {
    await validatePublicUrl(url);
    if (running.has(id)) return navigate(id, url);
    if (running.size >= maxSessions)
      throw new WorkerError(
        "SESSION_LIMIT",
        `Close an active session before opening another (limit ${maxSessions}).`,
        409,
      );
    if (!sessions.has(id) && sessions.size >= 20)
      throw new WorkerError(
        "PROFILE_LIMIT",
        "The worker has reached its 20 saved-profile limit.",
        409,
      );
    const previous = sessions.get(id);
    const profileDir = join(directory(id), "profile");
    const tempDirectory = join("/tmp", `openfuse-downloads-${id}`);
    await mkdir(profileDir, { recursive: true, mode: 0o700 });
    await mkdir(tempDirectory, { recursive: true, mode: 0o700 });
    let context: BrowserContext;
    try {
      const { chromium } = await import("playwright");
      context = await chromium.launchPersistentContext(profileDir, {
        // Chromium does not need the worker API credential in its environment.
        env: {
          HOME: process.env.HOME ?? "/tmp",
          PATH: process.env.PATH ?? "/usr/bin:/bin",
          LANG: "C.UTF-8",
        },
        headless: true,
        viewport: { width: 1280, height: 800 },
        proxy: { server: proxy.url, bypass: "<-loopback>" },
        serviceWorkers: "block",
        acceptDownloads: true,
        downloadsPath: tempDirectory,
        timeout: 25_000,
        args: [
          "--disable-quic",
          "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
          "--disable-extensions",
          "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
        ],
      });
    } catch {
      if (!previous) await rm(directory(id), { recursive: true, force: true });
      await rm(tempDirectory, { recursive: true, force: true });
      throw new WorkerError(
        "BROWSER_UNAVAILABLE",
        "Chromium could not start. Rebuild the browser-worker image and check its resource limits.",
        503,
      );
    }
    try {
      const statePath = join(directory(id), "storage.json");
      try {
        const state = JSON.parse(await readFile(statePath, "utf8")) as Awaited<
          ReturnType<BrowserContext["storageState"]>
        >;
        await context.addCookies(state.cookies);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      }
      await context.route("**/*", async (route) => {
        try {
          await validatePublicUrl(route.request().url());
          await route.continue();
        } catch {
          await route.abort("blockedbyclient").catch(() => {});
        }
      });
      await context.routeWebSocket("**/*", (socket) => socket.close());
      for (const old of context.pages()) await old.close();
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const instance: Running = { context, page, touched: Date.now(), pending: new Set() };
      running.set(id, instance);
      context.on("page", (popup) => {
        void popup.close();
      });
      page.on("dialog", (dialog) => {
        void dialog.dismiss();
      });
      page.on("download", (download) => {
        const pending = downloads(id).then((saved) =>
          capturePdfDownload({
            directory: directory(id),
            tempDirectory,
            download,
            limitReached: saved.length + instance.pending.size > 20,
          }),
        );
        instance.pending.add(pending);
        void pending.then(
          () => instance.pending.delete(pending),
          () => {
            instance.downloadError = true;
            instance.pending.delete(pending);
          },
        );
      });
      const initial: Session = {
        id,
        title: previous?.title ?? "New session",
        url,
        status: "active",
        updatedAt: new Date().toISOString(),
      };
      sessions.set(id, initial);
      await persist(initial);
      return await navigate(id, url);
    } catch (error) {
      await context.close().catch(() => {});
      await Promise.allSettled(running.get(id)?.pending ?? []);
      running.delete(id);
      if (previous) {
        const failed: Session = {
          ...previous,
          url,
          status: "error",
          updatedAt: new Date().toISOString(),
        };
        sessions.set(id, failed);
        await persist(failed);
      } else {
        sessions.delete(id);
        await rm(directory(id), { recursive: true, force: true });
      }
      await rm(tempDirectory, { recursive: true, force: true });
      throw error;
    }
  }
  const sweeper = setInterval(() => {
    for (const [id, instance] of running)
      if (Date.now() - instance.touched > idleTimeoutMs * (instance.drafting ? 4 : 1)) {
        void serial(id, () => closeSession(id)).catch(() => {});
      }
  }, 60_000);
  sweeper.unref();
  return {
    list: () => [...sessions.values()],
    create: (id: string, url: string) =>
      serial("create", () => serial(id, () => createSession(id, url))),
    navigate: (id: string, url: string) => serial(id, () => navigate(id, url)),
    closeSession: (id: string) => serial(id, () => closeSession(id)),
    deleteSession: (id: string, onlyClosed?: boolean) =>
      serial(id, () => deleteSession(id, onlyClosed)),
    screenshot: (id: string) =>
      serial(id, () => active(id).page.screenshot({ type: "png", timeout: 10_000 })),
    read: (id: string) =>
      serial(id, async () => {
        const { page } = active(id);
        await validatePublicUrl(page.url());
        // Evaluation is fixed by the worker; callers cannot inject JavaScript.
        const result = await page.evaluate(() => {
          const text = document.body?.innerText ?? "";
          return {
            url: location.href,
            title: document.title.slice(0, 300),
            text: text.slice(0, 100_000),
            truncated: text.length > 100_000,
          };
        });
        await validatePublicUrl(result.url);
        const session: Session = {
          id,
          url: result.url,
          title: result.title,
          status: "active",
          updatedAt: new Date().toISOString(),
        };
        sessions.set(id, session);
        await persist(session);
        return result;
      }),
    input: (id: string, input: Record<string, unknown>) =>
      serial(id, async () => {
        const { page } = active(id);
        const { type, x, y, key, text, deltaY } = input;
        if (
          type === "click" &&
          typeof x === "number" &&
          typeof y === "number" &&
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          x >= 0 &&
          x < 1280 &&
          y >= 0 &&
          y < 800
        )
          await page.mouse.click(x, y);
        else if (type === "text" && typeof text === "string" && text.length <= 10_000)
          await page.keyboard.insertText(text);
        else if (
          type === "key" &&
          typeof key === "string" &&
          /^(Enter|Tab|Escape|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|Control\+a|Meta\+a|Shift\+Tab)$/.test(
            key,
          )
        )
          await page.keyboard.press(key);
        else if (
          type === "scroll" &&
          typeof deltaY === "number" &&
          Number.isFinite(deltaY) &&
          Math.abs(deltaY) <= 5000
        )
          await page.mouse.wheel(0, deltaY);
        else throw new WorkerError("INVALID_INPUT", "Unsupported browser input or coordinates.");
        return refresh(id);
      }),
    login: (id: string, input: Record<string, unknown>) =>
      serial(id, async () => {
        const { origins, username, password } = input;
        if (
          !Array.isArray(origins) ||
          !origins.length ||
          !origins.every((origin) => typeof origin === "string") ||
          typeof username !== "string" ||
          typeof password !== "string" ||
          !password ||
          username.length > 1000 ||
          password.length > 1000
        )
          throw new WorkerError(
            "INVALID_LOGIN",
            "A login needs its sites, a username and a password.",
          );
        const { page } = active(id);
        // The server decides which origins a login belongs to; this re-checks before every keystroke.
        const onSite = () => {
          if (!origins.includes(new URL(page.url()).origin))
            throw new WorkerError(
              "ORIGIN_MISMATCH",
              "The page is not on the saved login's site.",
              403,
            );
        };
        const noForm = new WorkerError(
          "NO_LOGIN_FORM",
          "No sign-in form was found on this page.",
          422,
        );
        // page.locator searches only the main frame, so a cross-origin iframe never gets the secret.
        const passwordField = page.locator("input[type=password]:visible").first();
        const usernameField = page
          .locator(
            [
              'input[autocomplete~="username" i]',
              "input[type=email]",
              "input[name*=user i]",
              "input[name*=email i]",
              "input[name*=login i]",
              "input[id*=user i]",
              "input[id*=email i]",
            ]
              .map((selector) => `${selector}:not([type=password]):not([type=hidden]):visible`)
              .join(", "),
          )
          .first();
        onSite();
        if (!(await passwordField.count())) {
          // Two-step sign-in: the username page comes first, the password page after it.
          if (!(await usernameField.count())) throw noForm;
          await usernameField.fill(username);
          await usernameField.press("Enter");
          await passwordField.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
            throw noForm;
          });
          onSite();
        } else if (username && (await usernameField.count())) {
          await usernameField.fill(username);
          onSite();
        }
        await passwordField.fill(password);
        onSite();
        await passwordField.press("Enter");
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        await validatePublicUrl(page.url());
        return {
          session: await refresh(id),
          passwordFieldVisible: (await page.locator("input[type=password]:visible").count()) > 0,
        };
      }),
    snapshot: (id: string) => serial(id, () => snapshot(id)),
    act: (id: string, input: Record<string, unknown>) =>
      serial(id, async () => {
        const { page } = active(id);
        await validatePublicUrl(page.url());
        const { action, ref, text, allowSubmit } = input;
        if (action === "press") {
          if (
            typeof text !== "string" ||
            !/^(Tab|Shift\+Tab|Escape|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End|Space)$/.test(
              text,
            )
          )
            throw new WorkerError(
              "INVALID_ACTION",
              "Press one of Tab, Shift+Tab, Escape, the arrow keys, PageUp, PageDown, Home, End or Space.",
            );
          await page.keyboard.press(text === "Space" ? " " : text);
        } else {
          if (typeof ref !== "string" || !/^(\d{1,2}\.)?\d{1,4}$/.test(ref))
            throw new WorkerError(
              "INVALID_ACTION",
              "Give the element's ref number from the snapshot.",
            );
          // A ref is unique on the page; find the frame that holds it ("2.5" lives in a frame).
          let target = page.locator(`[data-okitty-ref="${ref}"]`);
          if (ref.includes("."))
            for (const frame of page.frames()) {
              const candidate = frame.locator(`[data-okitty-ref="${ref}"]`);
              if (await candidate.count().catch(() => 0)) {
                await validatePublicUrl(frame.url());
                target = candidate;
                break;
              }
            }
          if (!(await target.count()))
            throw new WorkerError(
              "STALE_REF",
              "That element is gone; take a new snapshot and use its numbers.",
              409,
            );
          // Re-read the element now: the page could have changed it since the snapshot.
          const info = await target.evaluate(describeElement);
          if (action === "click") {
            if (info.submits && allowSubmit !== true)
              return { needsApproval: { name: info.name, url: page.url() } };
            await target.click({ timeout: 10_000 });
          } else if (action === "type") {
            if (info.password)
              throw new WorkerError(
                "PASSWORD_FIELD",
                "Passwords are typed only by login_with, never by browser actions.",
                403,
              );
            if (typeof text !== "string" || text.length > 10_000)
              throw new WorkerError(
                "INVALID_ACTION",
                "Typing needs text of at most 10000 characters.",
              );
            await target.fill(text, { timeout: 10_000 });
            active(id).drafting = true;
          } else if (action === "select") {
            if (typeof text !== "string" || text.length > 500)
              throw new WorkerError("INVALID_ACTION", "Selecting needs the option's text.");
            await target
              .selectOption({ label: text }, { timeout: 5000 })
              .catch(() => target.selectOption(text, { timeout: 5000 }));
          } else
            throw new WorkerError("INVALID_ACTION", "Action must be click, type, select or press.");
        }
        await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        return snapshot(id);
      }),
    downloads: async (id: string) => {
      const saved = await downloads(id);
      if (running.get(id)?.downloadError)
        throw new WorkerError(
          "DOWNLOAD_STORE_FAILED",
          "A download outcome could not be saved. Check worker storage and try again.",
          500,
        );
      return { downloads: saved, failures: await readDownloadFailures(directory(id)) };
    },
    download: async (id: string, downloadId: string) => {
      validateSessionId(downloadId);
      const metadata = (await downloads(id)).find((item) => item.id === downloadId);
      if (!metadata) throw new WorkerError("DOWNLOAD_NOT_FOUND", "PDF download not found.", 404);
      const path = join(directory(id), "downloads", `${downloadId}.pdf`);
      const info = await stat(path);
      if (info.size > MAX_DOWNLOAD_BYTES)
        throw new WorkerError("DOWNLOAD_TOO_LARGE", "The PDF exceeds 10 MiB.", 413);
      return { metadata, bytes: await readFile(path) };
    },
    close: async () => {
      clearInterval(sweeper);
      await Promise.allSettled([...queues.values()]);
      await Promise.allSettled([...running.keys()].map(closeSession));
      await proxy.close();
    },
  };
}

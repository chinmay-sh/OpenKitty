import "./config.ts";
import { randomUUID } from "node:crypto";
import { serveStatic } from "@hono/node-server/serve-static";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import {
  calendarRangeSchema,
  emailDraftSchema,
  proposalSchema,
} from "../../../packages/domain/src/index.ts";
import { ActionService, grantOptions } from "./actions.ts";
import { agentConfigured, makeRuntime } from "./agent.ts";
import { createAuth } from "./auth.ts";
import { BrowserService } from "./browser.ts";
import { ComputerService, type DockerRunner, resolveComputerDeployment } from "./computer.ts";
import { computerRoutes } from "./computer-routes.ts";
import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { agentRoutes } from "./engine/routes.ts";
import { AgentService } from "./engine/service.ts";
import { AppError } from "./errors.ts";
import { Files } from "./files.ts";
import { GoogleAuth } from "./google-auth.ts";
import { rateLimit } from "./rate-limit.ts";
import {
  SpeechError,
  speak,
  speechCapabilities,
  speechConfigFromEnv,
  transcribe,
} from "./speech/index.ts";
import { createLiveRelay, liveConfigFromEnv } from "./speech/live.ts";
import { newThread, SqlAgentRunner, type ThreadRecord } from "./threads.ts";
import { WorkspaceService } from "./workspace.ts";

function sameOrigin(origin: string, host?: string) {
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function createApp(
  db: Store,
  config: Config,
  options: { docker?: DockerRunner } = {},
) {
  await resolveComputerDeployment(config);
  const auth = await createAuth(db, config),
    files = new Files(db, config, auth),
    google = new GoogleAuth(db, config),
    workspace = new WorkspaceService(db, config, files, google);
  const actions = new ActionService(db, {
    execute: (owner, input, connectionId, targetVersion) =>
      workspace.execute(owner, input, connectionId, targetVersion),
    prepare: (owner, input, connectionId) => workspace.prepare(owner, input, connectionId),
    connected: (owner) => workspace.connected(owner),
    connection: (owner) => workspace.connection(owner),
  });
  const browser = new BrowserService(db, config, auth, files);
  const computer = new ComputerService(db, config, options.docker);
  const agent = new AgentService(db, config, workspace, files, actions, browser, computer);
  const runner = new SqlAgentRunner(db);
  const runtime = makeRuntime(config, agent, auth, runner);
  const app = new Hono<{ Variables: { owner: string } }>();
  const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });
  const origins = new Set([...config.allowedOrigins, new URL(config.publicUrl).origin]);
  app.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    // The bundled web app calls its own server, so same-origin requests work at any address
    // (localhost, a LAN IP, a tunnel hostname); other origins must be listed in ALLOWED_ORIGINS.
    if (origin && !origins.has(origin) && !sameOrigin(origin, c.req.header("host")))
      return c.json({ error: "Origin is not allowed" }, 403);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.use(
    "*",
    cors({
      origin: (origin) => (origins.has(origin) ? origin : undefined),
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    }),
  );
  app.use(
    "*",
    bodyLimit({
      maxSize: 12 * 1024 * 1024,
      onError: (c) => c.json({ error: "Request is too large; PDFs must be 10 MB or smaller" }, 413),
    }),
  );
  app.use("/api/*", rateLimit(Boolean(config.trustProxy)));
  app.onError((error, c) => {
    if (error instanceof z.ZodError)
      return c.json({ error: error.issues.map((i) => i.message).join("; ") }, 422);
    if (error instanceof AppError) return c.json({ error: error.message }, error.status);
    if (error instanceof SpeechError)
      return c.json({ error: error.message }, error.status as ContentfulStatusCode);
    if (error.name === "PdfError" || error.name === "RecurringEventError")
      return c.json({ error: error.message }, 422);
    if (error instanceof SyntaxError) return c.json({ error: "Invalid request data" }, 400);
    // Provider and document errors are useful, but raw stack traces and token-bearing responses are not.
    console.error(`[OpenKitty] ${error.name}`);
    return c.json(
      {
        error:
          error.name === "PdfError" || error.name === "GoogleApiError"
            ? error.message
            : "Request failed. Check the server setup and try again.",
      },
      502,
    );
  });
  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      mode: config.mode,
      agentConfigured: agentConfigured(config),
      browserConfigured: Boolean(config.workerUrl && config.workerToken),
    }),
  );
  let loginWindow = 0,
    loginAttempts = 0;
  app.post("/api/session", async (c) => {
    if (Date.now() - loginWindow > 60000) {
      loginWindow = Date.now();
      loginAttempts = 0;
    }
    if (++loginAttempts > 30)
      throw new AppError("Too many sign-in attempts. Try again in a minute.", 429);
    const body = z
      .object({ accessKey: z.string().optional(), deviceName: z.string().max(80).optional() })
      .parse(await c.req.json());
    const session = await auth.session(body.accessKey, body.deviceName);
    await workspace.ensureSample("local-user", actions);
    await agent.ensure("local-user");
    if (config.mode === "sample") await agent.refreshIdeas("local-user");
    return c.json(session);
  });
  app.get("/api/google/callback", async (c) => {
    if (c.req.query("error"))
      return c.html("<h1>Google connection cancelled</h1><p>You can return to OpenKitty.</p>", 400);
    const state = c.req.query("state"),
      code = c.req.query("code");
    if (!state || !code) throw new AppError("Google callback is incomplete");
    await google.callback(state, code);
    return c.html(
      "<h1>Google is connected</h1><p>Return to OpenKitty and refresh your workspace.</p>",
    );
  });
  app.use("/api/*", async (c, next) => {
    // The live voice socket authenticates with its first message instead (no headers on WebSockets).
    if (c.req.path === "/api/voice/live") return next();
    // A signed URL grants only the requests its page makes: reads, and the console's input.
    const method = c.req.method === "HEAD" ? "GET" : c.req.method;
    const signedRoute =
      (method === "GET" &&
        /^\/api\/files\/[^/]+\/content$|^\/api\/browsers\/[^/]+\/(?:preview|console)$/.test(
          c.req.path,
        )) ||
      (method === "POST" && /^\/api\/browsers\/[^/]+\/console$/.test(c.req.path));
    const owner =
      signedRoute && c.req.query("signature")
        ? auth.verify(new URL(c.req.url))
        : await auth.owner(c.req.header("authorization"));
    c.set("owner", owner);
    await next();
  });
  app.delete("/api/session", async (c) => {
    await auth.revoke(c.req.header("authorization"));
    return c.json({ ok: true });
  });
  app.get("/api/sessions", async (c) =>
    c.json({ devices: await auth.devices(c.get("owner"), c.req.header("authorization")) }),
  );
  app.delete("/api/sessions/:id", async (c) => {
    await auth.revokeDevice(
      c.get("owner"),
      z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .parse(c.req.param("id")),
    );
    return c.json({ ok: true });
  });
  app.get("/api/workspace", async (c) => {
    const [snapshot, reachable] = await Promise.all([
      workspace.snapshot(c.get("owner"), c.req.query("q")),
      browser.reachable(),
    ]);
    snapshot.browsers = snapshot.browsers.map((s) => browser.decorate(c.get("owner"), s));
    // A configured worker that does not answer is offline, not ready.
    snapshot.connections = snapshot.connections.map((connection) =>
      connection.id === "browser" && connection.status === "connected" && !reachable
        ? { ...connection, status: "unavailable" }
        : connection,
    );
    return c.json(snapshot);
  });
  app.route("/api/agent", agentRoutes(agent));
  app.route("/api/computer", computerRoutes(computer, files));
  app.get("/api/calendars", async (c) => c.json(await workspace.calendars(c.get("owner"))));
  app.get("/api/calendar/events", async (c) => {
    const query = z
      .object({
        calendarId: z.string().min(1).max(1024).optional(),
        timeMin: z.iso.datetime({ offset: true }).optional(),
        timeMax: z.iso.datetime({ offset: true }).optional(),
      })
      .parse(c.req.query());
    if (query.timeMin && query.timeMax) calendarRangeSchema.parse(query);
    return c.json(await workspace.events(c.get("owner"), query));
  });
  app.get("/api/mail/threads/:id", async (c) =>
    c.json(await workspace.thread(c.get("owner"), c.req.param("id"))),
  );
  app.post("/api/actions", async (c) => {
    const input = proposalSchema.parse(await c.req.json());
    if (input.kind === "email.send")
      for (const id of input.data.attachmentIds) await files.get(c.get("owner"), id);
    return c.json(await actions.propose(c.get("owner"), input), 201);
  });
  app.post("/api/actions/:id/decide", async (c) => {
    const body = z
      .object({
        hash: z.string(),
        decision: z.enum(["approve", "deny"]),
        grant: z.enum(["once", "task", "always"]).default("once"),
      })
      .parse(await c.req.json());
    return c.json(
      await actions.decide(c.get("owner"), c.req.param("id"), body.hash, body.decision, body.grant),
    );
  });
  app.get("/api/vault", async (c) => c.json({ secrets: await agent.vault.list(c.get("owner")) }));
  app.post("/api/vault", async (c) => {
    const body = z
      .object({
        label: z.string().trim().min(1).max(80),
        secret: z.string().min(1).max(8000),
        host: z.string().trim().min(1).max(253),
        confirmedHost: z.string().trim().min(1).max(253),
      })
      .parse(await c.req.json());
    return c.json(await agent.vault.add(c.get("owner"), body), 201);
  });
  app.delete("/api/vault/:id", async (c) => {
    await agent.vault.remove(c.get("owner"), c.req.param("id"));
    return c.json({ ok: true });
  });
  app.get("/api/logins", async (c) => {
    const owner = c.get("owner");
    return c.json({
      ...(await agent.logins.list(owner)),
      ...(await agent.logins.settings(owner)),
      submitSites: await agent.logins.submitSites(owner),
    });
  });
  app.post("/api/logins", async (c) => {
    const body = z
      .object({
        label: z.string().trim().min(1).max(80),
        site: z.string().trim().min(1).max(2048),
        confirmedHost: z.string().trim().min(1).max(253),
        username: z.string().max(1000),
        password: z.string().min(1).max(1000),
      })
      .parse(await c.req.json());
    return c.json(await agent.logins.add(c.get("owner"), body), 201);
  });
  app.put("/api/logins/settings", async (c) => {
    const body = z
      .object({
        alwaysAllowAll: z.boolean().optional(),
        alwaysAllowSubmits: z.boolean().optional(),
      })
      .parse(await c.req.json());
    return c.json(await agent.logins.setSettings(c.get("owner"), body));
  });
  app.put("/api/logins/submit-sites", async (c) => {
    const body = z
      .object({ origin: z.url().max(2048), alwaysAllow: z.boolean() })
      .parse(await c.req.json());
    return c.json(await agent.logins.setSubmitSite(c.get("owner"), body.origin, body.alwaysAllow));
  });
  app.get("/api/logins/requests", async (c) =>
    c.json({ requests: await agent.logins.requests(c.get("owner")) }),
  );
  app.post("/api/logins/requests/:id/decide", async (c) => {
    const body = z
      .object({
        decision: z.enum(["approve", "deny"]),
        always: z.enum(["site", "all"]).optional(),
      })
      .parse(await c.req.json());
    return c.json(
      await agent.logins.decide(c.get("owner"), c.req.param("id"), body.decision, body.always),
    );
  });
  app.patch("/api/logins/:id", async (c) => {
    const body = z
      .object({
        label: z.string().trim().min(1).max(80).optional(),
        username: z.string().max(1000).optional(),
        password: z.string().min(1).max(1000).optional(),
        alwaysAllow: z.boolean().optional(),
      })
      .parse(await c.req.json());
    return c.json(await agent.logins.update(c.get("owner"), c.req.param("id"), body));
  });
  app.delete("/api/logins/:id", async (c) => {
    await agent.logins.remove(c.get("owner"), c.req.param("id"));
    return c.json({ ok: true });
  });
  app.get("/api/mcp", async (c) => c.json({ servers: await agent.mcp.list(c.get("owner")) }));
  app.post("/api/mcp", async (c) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(60),
        url: z.url().max(2048),
        authHeaderName: z.string().trim().max(100).optional(),
        authHeaderValue: z.string().max(4000).optional(),
      })
      .parse(await c.req.json());
    return c.json(await agent.mcp.add(c.get("owner"), body), 201);
  });
  app.patch("/api/mcp/:id", async (c) => {
    const patch = z
      .object({
        enabled: z.boolean().optional(),
        name: z.string().trim().min(1).max(60).optional(),
      })
      .strict()
      .parse(await c.req.json());
    return c.json(await agent.mcp.update(c.get("owner"), c.req.param("id"), patch));
  });
  app.delete("/api/mcp/:id", async (c) => {
    await agent.mcp.remove(c.get("owner"), c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/api/mcp/:id/test", async (c) =>
    c.json(await agent.mcp.test(c.get("owner"), c.req.param("id"))),
  );
  app.get("/api/skills", async (c) => c.json({ skills: await agent.skills.list(c.get("owner")) }));
  app.post("/api/skills/import", async (c) => {
    const body = z
      .object({
        url: z.url().max(2048),
        names: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
      })
      .parse(await c.req.json());
    return c.json(await agent.skills.importFromGithub(c.get("owner"), body.url, body.names));
  });
  app.patch("/api/skills/:id", async (c) => {
    const body = z
      .object({ enabled: z.boolean() })
      .strict()
      .parse(await c.req.json());
    const { instructions: _, ...skill } = await agent.skills.setEnabled(
      c.get("owner"),
      c.req.param("id"),
      body.enabled,
    );
    return c.json(skill);
  });
  app.delete("/api/skills/:id", async (c) => {
    await agent.skills.remove(c.get("owner"), c.req.param("id"));
    return c.json({ ok: true });
  });
  app.get("/api/artifacts", async (c) =>
    c.json({ artifacts: await agent.artifacts.list(c.get("owner")) }),
  );
  app.get("/api/artifacts/:id", async (c) =>
    c.json(await agent.artifacts.get(c.get("owner"), c.req.param("id"))),
  );
  app.delete("/api/artifacts/:id", async (c) => {
    await agent.artifacts.remove(c.get("owner"), c.req.param("id"));
    return c.json({ ok: true });
  });
  app.get("/api/grants", async (c) =>
    c.json({ grants: await db.list(c.get("owner"), "grants"), options: grantOptions }),
  );
  app.delete("/api/grants/:id", async (c) => {
    if (!(await db.take(c.get("owner"), "grants", c.req.param("id"))))
      throw new AppError("Permission not found", 404);
    return c.json({ ok: true });
  });
  app.get("/api/drafts", async (c) => c.json(await db.list(c.get("owner"), "drafts")));
  app.post("/api/drafts", async (c) => {
    const body = emailDraftSchema
      .extend({ id: z.string().uuid().optional() })
      .parse(await c.req.json());
    const existing = body.id
      ? await db.get<{ createdAt: string }>(c.get("owner"), "drafts", body.id)
      : null;
    if (body.id && !existing) throw new AppError("Draft not found", 404);
    return c.json(
      await db.put(c.get("owner"), "drafts", {
        ...body,
        id: body.id ?? randomUUID(),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      }),
      201,
    );
  });
  app.get("/api/main-thread", async (c) => {
    const owner = c.get("owner");
    await db.insertIfAbsent(owner, "conversation-settings", {
      id: "main",
      threadId: randomUUID(),
      existing: false,
    });
    const main = await db.get<{ threadId: string }>(owner, "conversation-settings", "main");
    if (!main) throw new AppError("Main conversation could not be loaded", 503);
    await db.insertIfAbsent(
      owner,
      "threads",
      newThread(main.threadId, { name: "Main", isMain: true }),
    );
    return c.json({ threadId: main.threadId, existing: true });
  });
  const speech = speechConfigFromEnv();
  const live = liveConfigFromEnv();
  app.get("/api/capabilities", (c) =>
    c.json({ speech: { ...speechCapabilities(speech), live: live.apiKey ? "gemini" : null } }),
  );
  app.get(
    "/api/voice/live",
    upgradeWebSocket(() => {
      let relay: ReturnType<typeof createLiveRelay> | undefined;
      return {
        onOpen: (_event, socket) => {
          relay = createLiveRelay(live, socket, {
            authorize: (header) => auth.owner(header),
            onAudioSeconds: (owner, seconds) =>
              void agent.usage.record(owner, { audioSeconds: seconds }).catch(() => {}),
          });
        },
        onMessage: (event) => void relay?.message(String(event.data)),
        onClose: () => relay?.close(),
      };
    }),
  );
  app.get("/api/usage", async (c) => c.json(await agent.usage.get(c.get("owner"))));
  app.post("/api/voice/transcribe", async (c) => {
    const body = z
      .object({ audio: z.string().min(1), mime: z.string().regex(/^audio\/[\w.+-]+/) })
      .parse(await c.req.json());
    await agent.usage.assertWithinLimit(c.get("owner"));
    const audio = Buffer.from(body.audio, "base64");
    const text = await transcribe(speech.stt, audio, body.mime, c.req.raw.signal);
    // Compressed speech is roughly 16 kB per second.
    await agent.usage.record(c.get("owner"), { audioSeconds: audio.byteLength / 16000 });
    return c.json({ text });
  });
  app.post("/api/voice/speak", async (c) => {
    const body = z
      .object({ text: z.string().trim().min(1), voice: z.string().max(64).optional() })
      .parse(await c.req.json());
    await agent.usage.assertWithinLimit(c.get("owner"));
    const { audio, mime } = await speak(speech.tts, body.text, body.voice, c.req.raw.signal);
    // About 2.5 spoken words per second.
    await agent.usage.record(c.get("owner"), {
      audioSeconds: body.text.split(/\s+/).length / 2.5,
    });
    return c.body(audio as Uint8Array<ArrayBuffer>, 200, { "Content-Type": mime });
  });
  app.get("/api/threads", async (c) => {
    const query = z
      .object({
        includeArchived: z.enum(["true", "false"]).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        cursor: z.coerce.number().int().min(0).default(0),
      })
      .parse(c.req.query());
    const all = (await db.list<ThreadRecord>(c.get("owner"), "threads"))
      .filter((thread) => query.includeArchived === "true" || !thread.archived)
      .sort((a, b) => (b.lastRunAt ?? b.createdAt).localeCompare(a.lastRunAt ?? a.createdAt));
    const end = query.cursor + query.limit;
    return c.json({
      threads: all.slice(query.cursor, end),
      nextCursor: end < all.length ? String(end) : null,
    });
  });
  const threadId = z.string().uuid();
  app.post("/api/threads", async (c) => {
    const body = z
      .object({ id: threadId.optional(), name: z.string().trim().max(200).optional() })
      .parse(await c.req.json().catch(() => ({})));
    const thread = newThread(body.id ?? randomUUID(), { name: body.name || null });
    const created = await db.insertIfAbsent(c.get("owner"), "threads", thread);
    return c.json(
      created ?? (await db.get(c.get("owner"), "threads", thread.id)),
      created ? 201 : 200,
    );
  });
  app.patch("/api/threads/:id", async (c) => {
    const id = threadId.parse(c.req.param("id"));
    const patch = z
      .object({
        name: z.string().trim().min(1).max(200).optional(),
        archived: z.boolean().optional(),
      })
      .strict()
      .parse(await c.req.json());
    const updated = await db.compareAndSwap(
      c.get("owner"),
      "threads",
      id,
      {},
      {
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    );
    if (!updated) throw new AppError("Thread not found", 404);
    return c.json(updated);
  });
  app.delete("/api/threads/:id", async (c) => {
    const id = threadId.parse(c.req.param("id"));
    const thread = await db.get<ThreadRecord>(c.get("owner"), "threads", id);
    if (!thread) throw new AppError("Thread not found", 404);
    if (thread.isMain) throw new AppError("The main conversation cannot be deleted", 409);
    await runner.deleteThread(id);
    await browser.forgetThread(c.get("owner"), id);
    await db.remove(c.get("owner"), "threads", id);
    return c.json({ ok: true });
  });
  // Clears a conversation's messages but keeps the conversation; saved memory is separate.
  app.post("/api/threads/:id/clear", async (c) => {
    const id = threadId.parse(c.req.param("id"));
    if (!(await db.get<ThreadRecord>(c.get("owner"), "threads", id)))
      throw new AppError("Thread not found", 404);
    await runner.deleteThread(id);
    return c.json({ ok: true });
  });
  app.post("/api/files", async (c) => {
    const data = await c.req.parseBody();
    const file = data.file;
    if (!(file instanceof File)) throw new AppError("Choose a PDF file");
    return c.json(
      await files.import(
        c.get("owner"),
        file.name,
        new Uint8Array(await file.arrayBuffer()),
        "Uploaded by you",
      ),
      201,
    );
  });
  app.get("/api/files/:id/content", async (c) => {
    const file = await files.get(c.get("owner"), c.req.param("id"));
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    return c.body(await files.bytes(c.get("owner"), file.id));
  });
  app.post("/api/files/:id/fill", async (c) => {
    const body = z
      .object({ fields: z.record(z.string(), z.union([z.string(), z.boolean()])) })
      .parse(await c.req.json());
    return c.json(await files.fill(c.get("owner"), c.req.param("id"), body.fields), 201);
  });
  app.post("/api/mail/import-attachment", async (c) => {
    const body = z.object({ reference: z.string() }).parse(await c.req.json());
    return c.json(await workspace.importAttachment(c.get("owner"), body.reference), 201);
  });
  app.post("/api/google/connect", async (c) => {
    const body = z.object({ capability: z.enum(["read", "write"]) }).parse(await c.req.json());
    if (config.mode === "sample") {
      await db.put(c.get("owner"), "settings", {
        id: "google",
        enabled: true,
        connectionId: randomUUID(),
      });
      return c.json({ url: null, connected: true });
    }
    return c.json(await google.connect(c.get("owner"), body.capability === "write"));
  });
  app.post("/api/google/disconnect", async (c) => {
    if (config.mode === "sample")
      await db.put(c.get("owner"), "settings", { id: "google", enabled: false });
    else await google.disconnect(c.get("owner"));
    return c.json({ ok: true });
  });
  app.post("/api/browsers", async (c) => {
    const body = z.object({ url: z.url().max(4096) }).parse(await c.req.json());
    return c.json(await browser.create(c.get("owner"), body.url), 201);
  });
  app.get("/api/browsers/:id", async (c) => {
    const owner = c.get("owner");
    return c.json(browser.decorate(owner, await browser.get(owner, c.req.param("id"))));
  });
  app.delete("/api/browsers/:id", async (c) =>
    c.json(await browser.remove(c.get("owner"), c.req.param("id"))),
  );
  app.post("/api/browsers/:id/navigate", async (c) => {
    const body = z.object({ url: z.url().max(4096) }).parse(await c.req.json());
    return c.json(await browser.navigate(c.get("owner"), c.req.param("id"), body.url));
  });
  app.post("/api/browsers/:id/close", async (c) =>
    c.json(await browser.close(c.get("owner"), c.req.param("id"))),
  );
  app.get("/api/browsers/:id/read", async (c) =>
    c.json(await browser.read(c.get("owner"), c.req.param("id"))),
  );
  app.post("/api/browsers/:id/reopen", async (c) => {
    const raw = await c.req.text();
    const body = z.object({ url: z.url().max(4096).optional() }).parse(raw ? JSON.parse(raw) : {});
    return c.json(await browser.reopen(c.get("owner"), c.req.param("id"), body.url));
  });
  app.post("/api/browsers/:id/import-downloads", async (c) =>
    c.json(await browser.imports(c.get("owner"), c.req.param("id"))),
  );
  app.get("/api/browsers/:id/preview", async (c) => {
    const response = await browser.preview(c.get("owner"), c.req.param("id"));
    c.header("Content-Type", "image/png");
    return c.body(await response.arrayBuffer());
  });
  app.get("/api/browsers/:id/console", async (c) => {
    await browser.get(c.get("owner"), c.req.param("id"));
    c.header(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
    );
    return c.html(browser.console(c.get("owner"), c.req.param("id")));
  });
  app.post("/api/browsers/:id/console", async (c) => {
    await browser.input(c.get("owner"), c.req.param("id"), await c.req.json());
    return c.json({ ok: true });
  });
  app.all("/api/copilotkit/*", async (c) => {
    const response = await runtime.fetch(c.req.raw);
    // Runtime 1.70 emits SSE strings; a WHATWG Response body requires byte chunks.
    const encoder = new TextEncoder();
    const streaming = response.headers.get("content-type")?.includes("text/event-stream");
    let timer: ReturnType<typeof setInterval> | undefined;
    let atEventBoundary = true;
    const body = response.body?.pipeThrough(
      new TransformStream<string | Uint8Array, Uint8Array>({
        start(controller) {
          // Tunnels drop idle connections (Cloudflare after ~100 s), so long tool calls get an
          // SSE comment line every 15 s; clients ignore comments.
          if (streaming)
            timer = setInterval(() => {
              if (!atEventBoundary) return;
              try {
                controller.enqueue(encoder.encode(": ping\n\n"));
              } catch {
                clearInterval(timer);
              }
            }, 15_000);
        },
        transform(chunk, controller) {
          if (typeof chunk !== "string") return controller.enqueue(chunk);
          atEventBoundary = chunk.endsWith("\n\n");
          controller.enqueue(encoder.encode(chunk));
        },
        flush() {
          clearInterval(timer);
        },
      }),
    );
    const headers = new Headers(response.headers);
    if (streaming) headers.set("X-Accel-Buffering", "no");
    return new Response(body, { status: response.status, headers });
  });
  if (config.webDir) {
    const webDir = config.webDir;
    app.use("/*", serveStatic({ root: webDir }));
    // Client-side routes fall back to the app shell; unknown API paths stay 404.
    app.get("*", async (c, next) =>
      c.req.path.startsWith("/api/")
        ? next()
        : serveStatic({ root: webDir, path: "index.html" })(c, next),
    );
  } else
    app.get("/", (c) =>
      c.json({ name: "OpenKitty", app: "http://localhost:8081", health: "/api/health" }),
    );
  return { app, auth, files, actions, workspace, agent, computer, injectWebSocket };
}

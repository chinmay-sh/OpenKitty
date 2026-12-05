import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import type { Message } from "@ag-ui/client";
import type { RunAgentInput } from "@ag-ui/core";
import { lastValueFrom, toArray } from "rxjs";
import { createApp } from "../apps/server/src/app.ts";
import { createStore } from "../apps/server/src/db.ts";
import { ConversationAgent } from "../apps/server/src/engine/conversation.ts";
import { guardTools, heldForConfirmation } from "../apps/server/src/engine/injection-guard.ts";
import {
  type LoginFill,
  Logins,
  loginOrigins,
  loginSite,
  type SignInDeps,
} from "../apps/server/src/logins.ts";
import { browserFixture } from "./helpers/browser.ts";
import { modelFixture } from "./helpers/model.ts";

const key = randomBytes(32).toString("base64");
const password = "hunter2-secret";
const scope = { threadId: "thread-1" };

test("sites are https-only and bind to their exact host or its www twin", () => {
  assert.deepEqual(loginSite("LinkedIn.com"), {
    host: "linkedin.com",
    origin: "https://linkedin.com",
    loginUrl: "https://linkedin.com/",
  });
  assert.equal(
    loginSite("https://www.indeed.com/account/login").loginUrl,
    "https://www.indeed.com/account/login",
  );
  assert.throws(() => loginSite("http://example.com"), /https/);
  assert.throws(() => loginSite("https://example.com:8443"), /https/);
  assert.throws(() => loginSite("localhost"), /https/);
  assert.deepEqual(loginOrigins("https://google.com"), [
    "https://google.com",
    "https://www.google.com",
  ]);
  assert.deepEqual(loginOrigins("https://www.indeed.com"), [
    "https://www.indeed.com",
    "https://indeed.com",
  ]);
  assert.ok(!loginOrigins("https://google.com").includes("https://sites.google.com"));
});

test("saved logins need the host confirmed, are encrypted at rest and never list a password", async (t) => {
  const store = await createStore();
  t.after(() => store.close());
  const logins = new Logins(store, key);
  await assert.rejects(
    logins.add("o", {
      label: "Jobs",
      site: "example.com",
      confirmedHost: "examp1e.com",
      username: "kit",
      password,
    }),
    /Confirm the exact site: example.com/,
  );
  await assert.rejects(
    new Logins(store).add("o", {
      label: "Jobs",
      site: "example.com",
      confirmedHost: "example.com",
      username: "kit",
      password,
    }),
    /TOKEN_ENCRYPTION_KEY/,
  );
  const entry = await logins.add("o", {
    label: "Jobs",
    site: "example.com",
    confirmedHost: "example.com",
    username: "kit",
    password,
  });
  assert.equal(entry.origin, "https://example.com");
  assert.ok(!JSON.stringify(entry).includes(password));
  assert.ok(!JSON.stringify(await store.list("o", "logins")).includes(password));
  const listed = await logins.list("o");
  assert.equal(listed.bitwarden.status, "off");
  assert.ok(!JSON.stringify(listed).includes(password));
  assert.equal((await logins.update("o", entry.id, { alwaysAllow: true })).alwaysAllow, true);
  await logins.remove("o", entry.id);
  assert.deepEqual((await logins.list("o")).logins, []);
});

function fakeDeps() {
  const fills: { url: string; fill: LoginFill }[] = [];
  const notices: string[] = [];
  const deps: SignInDeps = {
    notify: async (_title, body, key) => {
      notices.push(`${key}:${body}`);
    },
    open: async (url, fill) => {
      fills.push({ url, fill });
      return {
        sessionId: "session-1",
        url: `${new URL(url).origin}/feed`,
        title: "Feed",
        text: `Signed in. Your password ${fill.password} was accepted.`,
        truncated: false,
        passwordFieldVisible: false,
      };
    },
  };
  return { deps, fills, notices };
}

test("each sign-in waits for one approval unless the site or all logins are always allowed", async (t) => {
  const store = await createStore();
  t.after(() => store.close());
  let now = Date.parse("2026-12-05T10:00:00Z");
  const logins = new Logins(store, key, undefined, () => now);
  const { deps, fills, notices } = fakeDeps();
  const login = await logins.add("o", {
    label: "Jobs",
    site: "https://example.com/login",
    confirmedHost: "example.com",
    username: "kit",
    password,
  });

  await assert.rejects(
    logins.signIn("o", { loginId: login.id, url: "https://evil.example.net/", scope }, deps),
    /may only be used on https:\/\/example.com/,
  );
  const first = await logins.signIn("o", { loginId: login.id, scope }, deps);
  assert.equal(first.status, "waiting_approval");
  assert.equal(notices.length, 1);
  const again = await logins.signIn("o", { loginId: login.id, scope }, deps);
  assert.ok("requestId" in again && "requestId" in first && again.requestId === first.requestId);
  assert.equal(notices.length, 1, "a pending request is reused, not re-sent");
  assert.equal(fills.length, 0);
  assert.equal((await logins.requests("o")).length, 1);

  await logins.decide("o", (first as { requestId: string }).requestId, "approve");
  const signed = await logins.signIn("o", { loginId: login.id, scope }, deps);
  assert.equal(signed.status, "signed_in");
  assert.ok("text" in signed && !signed.text.includes(password) && signed.signedIn);
  assert.deepEqual(fills[0], {
    url: "https://example.com/login",
    fill: {
      origins: ["https://example.com", "https://www.example.com"],
      username: "kit",
      password,
    },
  });
  // The approval was used once; the next sign-in asks again.
  const next = await logins.signIn("o", { loginId: login.id, scope }, deps);
  assert.equal(next.status, "waiting_approval");
  await logins.decide("o", (next as { requestId: string }).requestId, "deny");
  assert.match(
    String(
      ((await logins.signIn("o", { loginId: login.id, scope }, deps)) as { error: string }).error,
    ),
    /declined/,
  );
  const late = await logins.signIn("o", { loginId: login.id, scope }, deps);
  now += 31 * 60 * 1000;
  await assert.rejects(
    logins.decide("o", (late as { requestId: string }).requestId, "approve"),
    /no longer waiting/,
  );
  assert.match(
    String(
      ((await logins.signIn("o", { loginId: login.id, scope }, deps)) as { error: string }).error,
    ),
    /expired/,
  );
  assert.equal(fills.length, 1);

  // "Always allow this site" from the approval card.
  const ask = await logins.signIn("o", { loginId: login.id, scope }, deps);
  await logins.decide("o", (ask as { requestId: string }).requestId, "approve", "site");
  assert.equal((await logins.get("o", login.id)).alwaysAllow, true);
  await logins.signIn("o", { loginId: login.id, scope }, deps);
  assert.equal((await logins.signIn("o", { loginId: login.id, scope }, deps)).status, "signed_in");
  assert.equal(fills.length, 3);

  // The blanket switch covers logins that are not individually allowed.
  const other = await logins.add("o", {
    label: "Other",
    site: "other.example.org",
    confirmedHost: "other.example.org",
    username: "kit",
    password: "other-secret",
  });
  assert.equal(
    (await logins.signIn("o", { loginId: other.id, scope }, deps)).status,
    "waiting_approval",
  );
  await logins.setSettings("o", { alwaysAllowAll: true });
  assert.equal(
    (await logins.signIn("o", { loginId: other.id, scope: { threadId: "t2" } }, deps)).status,
    "signed_in",
  );
});

async function bitwardenServer(t: TestContext, locked = false) {
  const items = [
    {
      id: "item-1",
      name: "LinkedIn",
      type: 1,
      login: {
        username: "kit@example.com",
        password: "bw-secret",
        uris: [{ uri: "https://www.linkedin.com/login", match: null }],
      },
    },
    { id: "card-1", name: "Visa", type: 3, card: {} },
    { id: "item-2", name: "No site", type: 1, login: { username: "x", password: "y", uris: [] } },
  ];
  const server = createServer((request, response) => {
    response.writeHead(locked ? 400 : 200, { "content-type": "application/json" });
    if (locked)
      return response.end(JSON.stringify({ success: false, message: "Vault is locked." }));
    if (request.url === "/list/object/items")
      return response.end(JSON.stringify({ success: true, data: { object: "list", data: items } }));
    const item = items.find((entry) => request.url === `/object/item/${entry.id}`);
    response.end(JSON.stringify(item ? { success: true, data: item } : { success: false }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

test("Bitwarden logins are listed without secrets and fetched only when signing in", async (t) => {
  const store = await createStore();
  t.after(() => store.close());
  const logins = new Logins(store, key, await bitwardenServer(t));
  const { logins: listed, bitwarden } = await logins.list("o");
  assert.equal(bitwarden.status, "ok");
  assert.deepEqual(
    listed.map(({ id, label, origin, source }) => ({ id, label, origin, source })),
    [
      {
        id: "bw_item-1",
        label: "LinkedIn",
        origin: "https://www.linkedin.com",
        source: "bitwarden",
      },
    ],
  );
  assert.ok(!JSON.stringify(listed).includes("bw-secret"));
  await assert.rejects(logins.remove("o", "bw_item-1"), /in Bitwarden/);
  await logins.update("o", "bw_item-1", { alwaysAllow: true });
  const { deps, fills } = fakeDeps();
  const signed = await logins.signIn("o", { loginId: "bw_item-1", scope }, deps);
  assert.equal(signed.status, "signed_in");
  assert.ok("text" in signed && !signed.text.includes("bw-secret"));
  assert.deepEqual(fills[0].fill, {
    origins: ["https://www.linkedin.com", "https://linkedin.com"],
    username: "kit@example.com",
    password: "bw-secret",
  });

  const lockedLogins = new Logins(store, key, await bitwardenServer(t, true));
  const result = await lockedLogins.list("o");
  assert.equal(result.bitwarden.status, "unavailable");
  assert.match(String("error" in result.bitwarden && result.bitwarden.error), /locked/);
});

test("the chat guard holds login_with after untrusted reads this turn", async () => {
  let ran = false;
  const tools = guardTools(
    [
      {
        name: "login_with",
        execute: async () => {
          ran = true;
          return {};
        },
      },
    ],
    [
      { id: "u", role: "user", content: "check my jobs" },
      {
        id: "a",
        role: "assistant",
        toolCalls: [
          { id: "c", type: "function", function: { name: "browse_web", arguments: "{}" } },
        ],
      },
    ] as Message[],
  );
  const execute = tools[0].execute as (args: unknown) => Promise<unknown>;
  assert.deepEqual(await execute({}), heldForConfirmation);
  assert.equal(ran, false);
});

function loginWorker(t: TestContext) {
  const fills: Record<string, unknown>[] = [];
  return browserFixture(t, (path, body) => {
    if (path.endsWith("/login")) {
      fills.push(body);
      return {
        data: {
          session: {
            id: path.split("/")[2],
            title: "Feed",
            url: "https://example.com/feed",
            status: "active",
            updatedAt: new Date().toISOString(),
          },
          passwordFieldVisible: false,
        },
      };
    }
    if (path.endsWith("/read"))
      return {
        data: {
          url: "https://example.com/feed",
          title: "Feed",
          text: `Welcome back. (${password})`,
          truncated: false,
        },
      };
    return {
      data: {
        id: body.id,
        title: "Sign in",
        url: body.url,
        status: "active",
        updatedAt: new Date().toISOString(),
      },
    };
  }).then((fixture) => ({ ...fixture, fills }));
}

test("chat login_with types the password in the browser but never shows it to the model", async (t) => {
  const { requests } = await modelFixture(t, (index) =>
    index === 0 ? { name: "login_with", arguments: { loginId: loginId } } : undefined,
  );
  const worker = await loginWorker(t);
  const config = {
    ...worker.config,
    encryptionKey: key,
    agentBackend: "model",
    model: "openai/fixture",
  } as const;
  const server = await createApp(worker.db, config);
  t.after(() => server.agent.stop());
  const login = await server.agent.logins.add("local-user", {
    label: "Jobs",
    site: "example.com",
    confirmedHost: "example.com",
    username: "kit",
    password,
  });
  const loginId = login.id;
  await server.agent.logins.update("local-user", login.id, { alwaysAllow: true });
  const input: RunAgentInput = {
    threadId: "login-chat",
    runId: randomUUID(),
    messages: [{ id: randomUUID(), role: "user", content: "Sign in to my jobs site" }],
    tools: [],
    context: [],
    state: {},
  };
  const events = await lastValueFrom(
    new ConversationAgent(config, server.agent, "local-user").run(input).pipe(toArray()),
  );
  assert.equal(worker.fills.length, 1);
  assert.equal(worker.fills[0].password, password);
  assert.deepEqual(worker.fills[0].origins, ["https://example.com", "https://www.example.com"]);
  const serialized = JSON.stringify(events);
  assert.match(serialized, /signed_in/);
  assert.ok(!serialized.includes(password), "no tool event may carry the password");
  assert.ok(requests.every((request) => !request.body.includes(password)));
});

test("a delegated task pauses on a sign-in and resumes after approval", async (t) => {
  let loginId = "";
  // Each run's replies start at `base`, the provider request count when the run began.
  let base = 0;
  let script: { name: string; arguments: object }[] = [];
  const { requests } = await modelFixture(t, (index) => script[index - base]);
  const worker = await loginWorker(t);
  const app = await createApp(worker.db, {
    ...worker.config,
    encryptionKey: key,
    agentBackend: "model",
    model: "openai/fixture",
  });
  t.after(() => app.agent.stop());
  loginId = (
    await app.agent.logins.add("owner", {
      label: "Jobs",
      site: "example.com",
      confirmedHost: "example.com",
      username: "kit",
      password,
    })
  ).id;
  script = [{ name: "login_with", arguments: { loginId } }];
  const task = await app.agent.createTask("owner", { prompt: "Sign in to my jobs site" });
  await app.agent.worker.tick();
  const waiting = await app.agent.getTask("owner", task.id);
  assert.equal(waiting.status, "waiting_approval", waiting.error ?? waiting.question);
  const [request] = await app.agent.logins.requests("owner");
  assert.equal(request.taskId, task.id);
  assert.ok(
    (await worker.db.list<{ body: string }>("owner", "notifications")).some((note) =>
      note.body.includes("Jobs"),
    ),
  );
  const seen = requests.length;
  await app.agent.worker.tick();
  assert.equal(requests.length, seen, "a pending sign-in keeps the task parked");
  await app.agent.logins.decide("owner", request.id, "approve");
  base = requests.length;
  script = [
    { name: "login_with", arguments: { loginId } },
    { name: "finish_task", arguments: { summary: "Signed in." } },
  ];
  await app.agent.worker.tick();
  const done = await app.agent.getTask("owner", task.id);
  assert.equal(done.status, "succeeded", done.error ?? done.question);
  assert.equal(worker.fills.length, 1);
  assert.ok(requests.every((entry) => !entry.body.includes(password)));
});

test("submit-like clicks wait for one approval unless that site or all submits are allowed", async (t) => {
  const store = await createStore();
  t.after(() => store.close());
  const logins = new Logins(store, key);
  const notices: string[] = [];
  const allowed: boolean[] = [];
  const deps = (risky: boolean) => ({
    notify: async (_title: string, body: string) => {
      notices.push(body);
    },
    act: async (allowSubmit: boolean) => {
      allowed.push(allowSubmit);
      return risky && !allowSubmit
        ? { needsApproval: { name: "Send application", url: "https://jobs.example.com/apply" } }
        : { url: "https://jobs.example.com/done", text: "Sent" };
    },
  });
  assert.deepEqual(await logins.browserAct("o", scope, deps(false)), {
    url: "https://jobs.example.com/done",
    text: "Sent",
  });
  const held = await logins.browserAct("o", scope, deps(true));
  assert.equal("status" in held && held.status, "waiting_approval");
  assert.match(notices[0], /Send application.*https:\/\/jobs\.example\.com/);
  const [request] = await logins.requests("o");
  assert.equal(request.kind, "submit");
  await logins.decide("o", request.id, "approve", "site");
  assert.deepEqual(await logins.submitSites("o"), ["https://jobs.example.com"]);
  allowed.length = 0;
  assert.equal("text" in (await logins.browserAct("o", scope, deps(true))) && "Sent", "Sent");
  assert.deepEqual(allowed, [false, true], "the approved click runs once, with allowSubmit");
  // Still allowed on later clicks, because the site is always allowed now.
  assert.ok("text" in (await logins.browserAct("o", scope, deps(true))));
  await logins.setSubmitSite("o", "https://jobs.example.com", false);
  assert.equal(
    "status" in (await logins.browserAct("o", scope, deps(true))) && "waiting",
    "waiting",
  );
  await logins.setSettings("o", { alwaysAllowSubmits: true });
  assert.ok("text" in (await logins.browserAct("o", { threadId: "t3" }, deps(true))));
});

test("chat browser_act holds a submit click for approval, then runs it with allowSubmit", async (t) => {
  const acts: Record<string, unknown>[] = [];
  const page = {
    url: "https://jobs.example.com/apply",
    title: "Apply",
    text: "Apply for this job",
    truncated: false,
    elements: [
      { ref: "1", role: "text", name: "Full name", value: "" },
      { ref: "2", role: "button", name: "Send application", submits: true },
    ],
    moreElements: false,
  };
  const worker = await browserFixture(t, (path, body) => {
    if (path.endsWith("/snapshot")) return { data: page };
    if (path.endsWith("/act")) {
      acts.push(body);
      return body.allowSubmit
        ? { data: { ...page, text: "Application sent", elements: [] } }
        : { data: { needsApproval: { name: "Send application", url: page.url } } };
    }
    if (path.endsWith("/read"))
      return { data: { url: page.url, title: page.title, text: page.text, truncated: false } };
    return {
      data: {
        id: body.id,
        title: "Apply",
        url: body.url,
        status: "active",
        updatedAt: new Date().toISOString(),
      },
    };
  });
  let base = 0;
  let script: { name: string; arguments: object }[] = [];
  const { requests } = await modelFixture(t, (index) => script[index - base]);
  const config = {
    ...worker.config,
    encryptionKey: key,
    agentBackend: "model",
    model: "openai/fixture",
  } as const;
  const server = await createApp(worker.db, config);
  t.after(() => server.agent.stop());
  const run = (content: string) =>
    lastValueFrom(
      new ConversationAgent(config, server.agent, "local-user")
        .run({
          threadId: "apply-chat",
          runId: randomUUID(),
          messages: [{ id: randomUUID(), role: "user", content }],
          tools: [],
          context: [],
          state: {},
        })
        .pipe(toArray()),
    );
  script = [
    { name: "browse_web", arguments: { url: page.url } },
    { name: "browser_snapshot", arguments: {} },
    { name: "browser_act", arguments: { action: "type", ref: "1", text: "Kit" } },
    { name: "browser_act", arguments: { action: "click", ref: "2" } },
  ];
  const first = JSON.stringify(await run("Apply to this job for me"));
  assert.match(first, /Send application/);
  assert.match(first, /waiting_approval/);
  assert.deepEqual(
    acts.map(({ action, allowSubmit }) => [action, allowSubmit]),
    [
      ["type", false],
      ["click", false],
    ],
  );
  const [request] = await server.agent.logins.requests("local-user");
  assert.equal(request.threadId, "apply-chat");
  await server.agent.logins.decide("local-user", request.id, "approve");
  base = requests.length;
  script = [{ name: "browser_act", arguments: { action: "click", ref: "2" } }];
  assert.match(JSON.stringify(await run("Approved, go ahead")), /Application sent/);
  assert.deepEqual(acts.at(-1), { action: "click", ref: "2", allowSubmit: true });
});

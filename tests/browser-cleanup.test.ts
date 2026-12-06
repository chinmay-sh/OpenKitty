import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import { createWorkerServer } from "../apps/worker/src/server.ts";
import type { BrowserSession } from "../packages/domain/src/index.ts";
import { browserFixture } from "./helpers/browser.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const session = (n: number, status: BrowserSession["status"], updatedAt: string) => ({
  id: id(n),
  title: "Saved page",
  url: "https://example.com/",
  status,
  updatedAt,
});
type Call = { method: string; path: string };

test("cleanup deletes closed sessions past retention but keeps open, recent and task sessions", async (t) => {
  const calls: Call[] = [];
  const { db, service } = await browserFixture(t, (path, _body, method) => {
    calls.push({ method, path });
    if (path === "/sessions")
      return {
        data: [
          session(1, "closed", daysAgo(30)), // old: deleted
          session(2, "closed", daysAgo(30)), // old but a running task uses it
          session(3, "active", daysAgo(30)), // open in the worker
          session(4, "closed", daysAgo(1)), // recent
          session(5, "closed", daysAgo(30)), // orphan profile without a record
        ],
      };
    return { data: { deleted: true } };
  });
  // Record 4 is old, but the worker's newer use wins; record 3 is stale, the worker has it open.
  for (const n of [1, 2, 3, 4])
    await db.put("owner", "browsers", session(n, "closed", daysAgo(30)));
  await db.put("owner", "browsers", session(6, "idle", daysAgo(30))); // record with no profile
  await db.put("owner", "tasks", { id: "t1", status: "running", state: { browserId: id(2) } });
  await db.put("owner", "tasks", { id: "t2", status: "succeeded", state: { browserId: id(1) } });

  assert.equal(await service.prune(), 3);
  assert.deepEqual(
    calls
      .filter((call) => call.method === "DELETE")
      .map((call) => call.path)
      .sort(),
    [1, 5, 6].map((n) => `/sessions/${id(n)}?closed=1`),
  );
  const left = (await db.list<BrowserSession>("owner", "browsers")).map((s) => s.id).sort();
  assert.deepEqual(left, [id(2), id(3), id(4)]);
});

test("at the profile limit the least recently used closed session makes room", async (t) => {
  const calls: Call[] = [];
  let full = true;
  const { db, service } = await browserFixture(t, (path, _body, method) => {
    calls.push({ method, path });
    if (path === "/sessions" && method === "GET")
      return {
        data: [
          session(1, "closed", daysAgo(2)),
          session(2, "closed", daysAgo(3)), // least recently used
          session(3, "active", daysAgo(9)), // open: never evicted
        ],
      };
    if (method === "DELETE") {
      full = false;
      return { data: { deleted: true } };
    }
    if (full)
      return {
        status: 409,
        data: {
          error: {
            code: "PROFILE_LIMIT",
            message: "The worker has reached its 20 saved-profile limit.",
          },
        },
      };
    return { data: session(9, "active", new Date().toISOString()) };
  });
  for (const n of [1, 2]) await db.put("owner", "browsers", session(n, "closed", daysAgo(5)));
  await db.put("owner", "browsers", session(9, "closed", daysAgo(1)));

  const opened = await service.reopen("owner", id(9));
  assert.equal(opened.status, "active");
  assert.deepEqual(
    calls.filter((call) => call.method === "DELETE").map((call) => call.path),
    [`/sessions/${id(2)}?closed=1`],
  );
  assert.equal(await db.get("owner", "browsers", id(2)), null);
});

test("DELETE /api/browsers/:id and chat deletion remove the session from the worker and store", async (t) => {
  const calls: Call[] = [];
  const { db, config } = await browserFixture(t, (path, _body, method) => {
    calls.push({ method, path });
    return { data: { deleted: true } };
  });
  const { app, auth, agent } = await createApp(db, config);
  t.after(() => agent.stop());
  const { token } = await auth.session();
  const headers = { Authorization: `Bearer ${token}` };
  const owner = "local-user";

  await db.put(owner, "browsers", session(1, "active", daysAgo(0)));
  const deleted = await app.request(`/api/browsers/${id(1)}`, { method: "DELETE", headers });
  assert.equal(deleted.status, 200);
  assert.deepEqual(calls.pop(), { method: "DELETE", path: `/sessions/${id(1)}` });
  assert.equal(await db.get(owner, "browsers", id(1)), null);
  const again = await app.request(`/api/browsers/${id(1)}`, { method: "DELETE", headers });
  assert.equal(again.status, 404);

  await db.put("someone-else", "browsers", session(2, "closed", daysAgo(0)));
  const unowned = await app.request(`/api/browsers/${id(2)}`, { method: "DELETE", headers });
  assert.equal(unowned.status, 404);

  await db.put(owner, "browsers", session(3, "closed", daysAgo(0)));
  await db.put(owner, "tasks", { id: "t1", status: "scheduled", state: { sessionId: id(3) } });
  const busy = await app.request(`/api/browsers/${id(3)}`, { method: "DELETE", headers });
  assert.equal(busy.status, 409);
  assert.ok(await db.get(owner, "browsers", id(3)));

  const threadId = "10000000-0000-4000-8000-000000000001";
  await db.put(owner, "threads", {
    id: threadId,
    name: "Chat",
    agentId: "default",
    archived: false,
    createdAt: daysAgo(0),
    updatedAt: daysAgo(0),
  });
  await db.put(owner, "chat-browsers", { id: threadId, sessionId: id(4) });
  await db.put(owner, "browsers", session(4, "active", daysAgo(0)));
  calls.length = 0;
  const chat = await app.request(`/api/threads/${threadId}`, { method: "DELETE", headers });
  assert.equal(chat.status, 200);
  assert.deepEqual(calls, [{ method: "DELETE", path: `/sessions/${id(4)}` }]);
  assert.equal(await db.get(owner, "browsers", id(4)), null);
  assert.equal(await db.get(owner, "chat-browsers", threadId), null);
});

test("worker DELETE /sessions/:id removes a saved profile and is idempotent", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "openkitty-worker-delete-"));
  await mkdir(join(dataDir, id(1), "profile"), { recursive: true });
  await writeFile(
    join(dataDir, id(1), "session.json"),
    JSON.stringify(session(1, "closed", daysAgo(3))),
  );
  const token = "test-worker-token-at-least-32-characters";
  const worker = await createWorkerServer({ token, dataDir });
  worker.server.listen(0, "127.0.0.1");
  await once(worker.server, "listening");
  const address = worker.server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const headers = { authorization: `Bearer ${token}` };
  try {
    assert.equal((await fetch(`${base}/sessions/${id(1)}`, { method: "DELETE" })).status, 401);
    const deleted = await fetch(`${base}/sessions/${id(1)}?closed=1`, {
      method: "DELETE",
      headers,
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { id: id(1), deleted: true });
    assert.deepEqual(await readdir(dataDir), []);
    assert.deepEqual(await (await fetch(`${base}/sessions`, { headers })).json(), []);
    const missing = await fetch(`${base}/sessions/${id(1)}`, { method: "DELETE", headers });
    assert.equal(missing.status, 200);
    const invalid = await fetch(`${base}/sessions/..%2Fescape`, { method: "DELETE", headers });
    assert.equal(invalid.status, 400);
  } finally {
    await worker.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

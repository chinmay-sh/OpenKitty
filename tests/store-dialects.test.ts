import assert from "node:assert/strict";
import { test } from "node:test";
import { contains, createStore, databaseTarget } from "../apps/server/src/db.ts";
import { Usage } from "../apps/server/src/usage.ts";

test("contains() follows Postgres jsonb @> semantics", () => {
  assert.ok(contains({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 2 } }));
  assert.ok(contains({ a: 1 }, {}));
  assert.ok(contains({ leaseId: null }, { leaseId: null }));
  assert.ok(!contains({}, { leaseId: null }), "a missing key is not null");
  assert.ok(!contains({ leaseId: "x" }, { leaseId: null }));
  assert.ok(contains({ list: [1, 2, 3] }, { list: [3, 1] }), "arrays match as subsets");
  assert.ok(!contains({ list: [1, 2] }, { list: [4] }));
  assert.ok(contains({ list: [{ id: "a", done: true }, { id: "b" }] }, { list: [{ id: "a" }] }));
  assert.ok(!contains({ a: [1] }, { a: 1 }));
  assert.ok(!contains({ a: { b: 1 } }, { a: [1] }));
  assert.ok(!contains({ status: "1" }, { status: 1 }));
});

test("DATABASE_URL picks the dialect", () => {
  assert.equal(databaseTarget({}).dialect, "sqlite");
  assert.equal(databaseTarget({ databaseUrl: "postgres://u@h/db" }).dialect, "postgres");
  assert.equal(databaseTarget({ databaseUrl: "postgresql://u@h/db" }).dialect, "postgres");
  assert.equal(databaseTarget({ databaseUrl: "mysql://u@h/db" }).dialect, "mysql");
  assert.deepEqual(databaseTarget({ databaseUrl: "sqlite:/data/x.db" }), {
    dialect: "sqlite",
    path: "/data/x.db",
  });
  assert.throws(() => databaseTarget({ databaseUrl: "mongodb://h" }), /DATABASE_URL/);
});

// Set TEST_DATABASE_URLS=postgres://...,mysql://... to run the same checks on server databases.
const urls = [
  undefined,
  ...(process.env.TEST_DATABASE_URLS ?? "").split(",").filter((url) => url.trim()),
];

for (const databaseUrl of urls) {
  const name = databaseUrl ? databaseTarget({ databaseUrl }).dialect : "sqlite";
  test(`store behaves the same on ${name}`, async () => {
    const store = await createStore({ databaseUrl });
    try {
      await store.db.deleteFrom("records").execute();
      await store.db.deleteFrom("thread_events").execute();
      const o = "owner";

      await store.put(o, "tasks", { id: "t1", status: "queued", n: 1 });
      await store.put(o, "tasks", { id: "t2", status: "running", goalId: "g1" });
      await store.put(o, "tasks", { id: "t1", status: "queued", n: 2 });
      assert.deepEqual(await store.get(o, "tasks", "t1"), { id: "t1", status: "queued", n: 2 });
      assert.equal(await store.get("other", "tasks", "t1"), null);
      assert.deepEqual(
        (await store.list<{ id: string }>(o, "tasks")).map((t) => t.id),
        ["t1", "t2"],
        "newest update first",
      );
      assert.deepEqual(
        (await store.listByStatus<{ id: string }>(o, "tasks", "running")).map((t) => t.id),
        ["t2"],
      );
      assert.deepEqual(
        (await store.listByGoalId<{ id: string }>(o, "tasks", "g1")).map((t) => t.id),
        ["t2"],
      );
      assert.deepEqual(
        (await store.listByIds<{ id: string }>(o, "tasks", ["t2", "missing"])).map((t) => t.id),
        ["t2"],
      );
      assert.deepEqual(
        (await store.scan<{ id: string }>("tasks")).map((r) => [r.owner, r.value.id]),
        [
          [o, "t2"],
          [o, "t1"],
        ],
      );

      assert.ok(await store.insertIfAbsent(o, "settings", { id: "main", v: 1 }));
      assert.equal(await store.insertIfAbsent(o, "settings", { id: "main", v: 2 }), null);
      assert.equal((await store.get<{ v: number }>(o, "settings", "main"))?.v, 1);

      await store.put(o, "tasks", { id: "lease", leaseId: null, state: { a: 1 }, tags: [1, 2] });
      assert.equal(
        await store.compareAndSwap(o, "tasks", "lease", { leaseId: "x" }, { leaseId: "y" }),
        null,
      );
      assert.deepEqual(
        await store.compareAndSwap(
          o,
          "tasks",
          "lease",
          { leaseId: null, state: { a: 1 }, tags: [2] },
          { leaseId: "mine" },
        ),
        { id: "lease", leaseId: "mine", state: { a: 1 }, tags: [1, 2] },
      );
      const racers = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          store.compareAndSwap(o, "tasks", "lease", { leaseId: "mine" }, { leaseId: `r${i}` }),
        ),
      );
      assert.equal(racers.filter(Boolean).length, 1, "exactly one concurrent swap wins");

      await store.put(o, "goals", {
        id: "g1",
        milestones: [
          { id: "m1", done: false },
          { id: "m2", done: false },
        ],
      });
      assert.equal(await store.setMilestoneDone(o, "g1", "nope", true), null);
      assert.deepEqual(await store.setMilestoneDone(o, "g1", "m2", true), {
        id: "g1",
        milestones: [
          { id: "m1", done: false },
          { id: "m2", done: true },
        ],
      });

      const now = "2026-01-01T00:00:00.000Z";
      await store.put(o, "actions", {
        id: "a1",
        status: "awaiting_review",
        expiresAt: "2026-01-01T00:30:00.000Z",
        taskId: "t2",
      });
      await store.put(o, "actions", {
        id: "a2",
        status: "awaiting_review",
        expiresAt: "2025-12-31T23:00:00.000Z",
      });
      assert.equal(await store.claim(o, "a2", "executing", now), null, "expired");
      assert.equal(
        (await store.claim<{ status: string }>(o, "a1", "executing", now))?.status,
        "executing",
      );
      assert.equal(await store.claim(o, "a1", "executing", now), null, "already claimed");
      await store.put(o, "actions", {
        id: "a3",
        status: "awaiting_review",
        expiresAt: "2026-01-01T00:30:00.000Z",
        taskId: "t1",
      });
      assert.equal(await store.claim(o, "a3", "executing", now), null, "task is not running");

      await store.recoverInterruptedActions();
      assert.equal(
        (await store.get<{ status: string }>(o, "actions", "a1"))?.status,
        "outcome_unknown",
      );

      await store.put(o, "credentials", { id: "google", connectionId: "c1", secret: "old" });
      assert.equal(await store.updateCredential(o, "c2", "new"), false);
      assert.equal(await store.updateCredential(o, "c1", "new"), true);
      assert.equal(
        (await store.get<{ secret: string }>(o, "credentials", "google"))?.secret,
        "new",
      );

      assert.deepEqual(await store.take(o, "settings", "main"), { id: "main", v: 1 });
      assert.equal(await store.take(o, "settings", "main"), null);
      await store.remove(o, "tasks", "t1");
      assert.equal(await store.get(o, "tasks", "t1"), null);

      await store.db.deleteFrom("usage").execute();
      const usage = new Usage(store, 10);
      await usage.record(o, { tokensOut: 1000 });
      await usage.record(o, { tokensOut: 1000 });
      assert.equal((await usage.get(o)).used, 8, "usage upserts add up");

      const big = "x".repeat(200_000);
      await store.put(o, "files", { id: "big", big });
      assert.equal((await store.get<{ big: string }>(o, "files", "big"))?.big.length, 200_000);
    } finally {
      // The same database may back a real server during manual checks; leave no fixtures behind.
      await store.db.deleteFrom("records").execute();
      await store.db.deleteFrom("usage").execute();
      await store.close();
    }
  });
}

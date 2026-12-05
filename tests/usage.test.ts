import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../apps/server/src/db.ts";
import { TaskWorker } from "../apps/server/src/engine/worker.ts";
import { dailyLimit, Usage, unitsFor, usageTokens } from "../apps/server/src/usage.ts";

test("units weigh output tokens and audio like Amuse", () => {
  assert.equal(unitsFor({ tokensIn: 1000 }), 1);
  assert.equal(unitsFor({ tokensOut: 1000 }), 4);
  assert.equal(unitsFor({ audioSeconds: 25 }), 3);
  assert.equal(unitsFor({}), 0);
  assert.equal(dailyLimit(undefined), 2000);
  assert.equal(dailyLimit("0"), 0);
  assert.equal(dailyLimit("nonsense"), 2000);
});

test("usage tokens are read from AG-UI arrays and TanStack TokenUsage", () => {
  assert.deepEqual(usageTokens([{ inputTokens: 10, outputTokens: 5 }, { inputTokens: 1 }]), {
    tokensIn: 11,
    tokensOut: 5,
  });
  assert.deepEqual(usageTokens({ promptTokens: 7, completionTokens: 3, totalTokens: 10 }), {
    tokensIn: 7,
    tokensOut: 3,
  });
  assert.deepEqual(usageTokens(undefined), { tokensIn: 0, tokensOut: 0 });
});

test("the daily cap blocks model runs and pauses background tasks", async () => {
  const store = await createStore();
  try {
    const usage = new Usage(store, 5);
    await usage.record("o", { tokensOut: 500 });
    assert.equal((await usage.get("o")).used, 2);
    await usage.meter("o").before();
    await usage.meter("o").record([{ inputTokens: 1000, outputTokens: 500 }]);
    assert.equal((await usage.get("o")).used, 5);
    await assert.rejects(usage.assertWithinLimit("o"), /usage limit/);
    assert.equal(await usage.exceeded("someone-else"), false);
    assert.equal(await new Usage(store, 0).exceeded("o"), false, "0 disables the cap");

    await store.put("o", "tasks", { id: "t1", status: "queued" });
    const ran: string[] = [];
    const worker = new TaskWorker(
      store,
      async (_owner, task) => {
        ran.push(task.id);
        return { status: "completed" };
      },
      { paused: (owner) => usage.exceeded(owner) },
    );
    await worker.tick();
    assert.deepEqual(ran, [], "queued work waits while the owner is over the cap");
  } finally {
    await store.close();
  }
});

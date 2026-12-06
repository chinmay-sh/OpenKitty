import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ActionService } from "../apps/server/src/actions.ts";
import { createStore } from "../apps/server/src/db.ts";
import { AgentService } from "../apps/server/src/engine/service.ts";
import type { AgentNotification, AgentTask } from "../packages/domain/src/agent.ts";

const owner = "owner-1";

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "openkitty-scheduled-"));
  const db = await createStore({ dataDir: join(root, "db") });
  const actions = new ActionService(db, { execute: async () => "", connected: async () => true });
  const service = new AgentService(
    db,
    {} as never,
    { connection: async () => ({ id: "conn-1" }) } as never,
    {} as never,
    actions,
    {} as never,
    {} as never,
  );
  // What the worker calls after each run.
  const settle = (task: AgentTask) =>
    (
      service as unknown as { publishOutcome(owner: string, task: AgentTask): Promise<void> }
    ).publishOutcome(owner, task);
  return { root, db, service, settle };
}

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

test("a task scheduled for later waits as scheduled; one due now starts at once", async () => {
  const { root, db, service } = await setup();
  try {
    const at = inAnHour();
    const later = await service.createTask(owner, {
      prompt: "Remind me to stretch",
      schedule: { at },
    });
    assert.equal(later.status, "scheduled");
    assert.equal(later.nextRunAt, new Date(at).toISOString());
    const now = await service.createTask(owner, {
      prompt: "Summarise my week",
      schedule: { at: new Date().toISOString(), repeat: "weekly", timeZone: "Asia/Kolkata" },
    });
    assert.equal(now.status, "queued");
    await assert.rejects(
      service.createTask(owner, { prompt: "x", schedule: { at: "tomorrow at nine" } }),
    );
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("a repeating task notifies on each run and goes back to scheduled with a fresh plan", async () => {
  const { root, db, service, settle } = await setup();
  try {
    const created = await service.createTask(owner, {
      prompt: "Every morning tell me to drink water",
      schedule: { at: new Date().toISOString(), repeat: "daily", timeZone: "UTC" },
    });
    for (const attempts of [1, 2]) {
      const finished: AgentTask = {
        ...created,
        status: "succeeded",
        attempts,
        result: "Drink some water!",
        state: { connectionId: "conn-1", notes: "from this run" },
        plan: created.plan.map((step) => ({ ...step, status: "succeeded" })),
      };
      await db.put(owner, "tasks", finished);
      await settle(finished);
      const next = await db.get<AgentTask>(owner, "tasks", created.id);
      assert.equal(next?.status, "scheduled");
      assert.ok(Date.parse(next?.nextRunAt ?? "") > Date.now());
      assert.deepEqual(next?.state, { connectionId: "conn-1" });
      assert.ok(next?.plan.every((step) => step.status === "pending"));
      assert.equal(next?.result, "Drink some water!");
    }
    const notes = await db.list<AgentNotification>(owner, "notifications");
    assert.equal(notes.filter((n) => n.body === "Drink some water!").length, 2);
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("a one-off scheduled task stays finished; resuming a paused schedule waits for its time", async () => {
  const { root, db, service, settle } = await setup();
  try {
    const once = await service.createTask(owner, {
      prompt: "Remind me about the dentist",
      schedule: { at: new Date().toISOString() },
    });
    const done: AgentTask = { ...once, status: "succeeded", attempts: 1, result: "Dentist!" };
    await db.put(owner, "tasks", done);
    await settle(done);
    assert.equal((await db.get<AgentTask>(owner, "tasks", once.id))?.status, "succeeded");

    const later = await service.createTask(owner, {
      prompt: "Weekly review",
      schedule: { at: inAnHour(), repeat: "weekly", timeZone: "UTC" },
    });
    assert.equal((await service.control(owner, later.id, "pause")).status, "paused");
    assert.equal((await service.control(owner, later.id, "resume")).status, "scheduled");
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
});

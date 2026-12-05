import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  AbstractAgent,
  type BaseEvent,
  EventType,
  type Message,
  type RunAgentInput,
} from "@ag-ui/client";
import { lastValueFrom, Observable, toArray } from "rxjs";
import { createStore } from "../apps/server/src/db.ts";
import { SqlAgentRunner, type ThreadRecord } from "../apps/server/src/threads.ts";

class EchoAgent extends AbstractAgent {
  readonly owner = "local-user";
  run(input: RunAgentInput): Observable<BaseEvent> {
    return new Observable((subscriber) => {
      const last = input.messages.at(-1) as { content?: string } | undefined;
      const messageId = `reply-${input.runId}`;
      subscriber.next({
        type: EventType.RUN_STARTED,
        threadId: input.threadId,
        runId: input.runId,
      });
      subscriber.next({ type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant" });
      for (const word of ["you ", "said ", String(last?.content)])
        subscriber.next({ type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: word });
      subscriber.next({ type: EventType.TEXT_MESSAGE_END, messageId });
      subscriber.next({
        type: EventType.RUN_FINISHED,
        threadId: input.threadId,
        runId: input.runId,
      });
      subscriber.complete();
    });
  }
}

const userMessage = (id: string, content: string): Message => ({ id, role: "user", content });
const input = (threadId: string, runId: string, messages: Message[]): RunAgentInput => ({
  threadId,
  runId,
  messages,
  tools: [],
  context: [],
  state: {},
  forwardedProps: {},
});

function textOf(events: BaseEvent[]) {
  return events
    .filter((event) => event.type === EventType.TEXT_MESSAGE_CONTENT)
    .map((event) => (event as unknown as { delta: string }).delta)
    .join("");
}

test("runs are stored, replayed after a restart, and name their thread", async () => {
  const dir = await mkdtemp(join(tmpdir(), "openkitty-threads-"));
  const dataDir = join(dir, "db");
  const threadId = "8f8b3f0e-5a0d-4b8a-9c39-2a6f1d1c0a11";
  try {
    let store = await createStore({ dataDir });
    let runner = new SqlAgentRunner(store);
    const agent = new EchoAgent({ agentId: "default", threadId });
    const first = [userMessage("u1", "hello there")];
    agent.messages = first;
    const live = await lastValueFrom(
      runner.run({ threadId, agent, input: input(threadId, "r1", first) }).pipe(toArray()),
    );
    assert.equal(textOf(live), "you said hello there");
    assert.equal(await runner.isRunning({ threadId }), false);
    assert.throws(() => {
      runner.run({ threadId, agent, input: input(threadId, "r2", first) });
      runner.run({ threadId, agent, input: input(threadId, "r3", first) });
    }, /already running/);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await store.close();

    store = await createStore({ dataDir });
    runner = new SqlAgentRunner(store);
    const replayed = await lastValueFrom(runner.connect({ threadId }).pipe(toArray()));
    assert.match(textOf(replayed), /^you said hello there/);
    const started = replayed.find((event) => event.type === EventType.RUN_STARTED) as
      | { input?: { messages?: Message[] } }
      | undefined;
    assert.equal(started?.input?.messages?.[0]?.id, "u1", "the user's turn is replayed");
    const thread = await store.get<ThreadRecord>("local-user", "threads", threadId);
    assert.equal(thread?.name, "hello there");
    assert.ok(thread?.lastRunAt);
    await store.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a run cut off by a restart is closed on the next connect", async () => {
  const store = await createStore();
  try {
    const threadId = "1d3c4b2a-0000-4000-8000-000000000001";
    await store.db
      .insertInto("thread_events")
      .values({
        thread_id: threadId,
        run_id: "dangling",
        seq: 0,
        event_json: JSON.stringify({ type: EventType.RUN_STARTED, threadId, runId: "dangling" }),
        created_at: Date.now(),
      })
      .execute();
    const runner = new SqlAgentRunner(store);
    const events = await lastValueFrom(runner.connect({ threadId }).pipe(toArray()));
    assert.ok(
      events.some((event) => event.type === EventType.RUN_ERROR),
      "an interrupted run gets a terminal error event",
    );
    const again = await lastValueFrom(runner.connect({ threadId }).pipe(toArray()));
    assert.equal(again.filter((event) => event.type === EventType.RUN_ERROR).length, 1);
    await runner.deleteThread(threadId);
    assert.deepEqual(
      await lastValueFrom(runner.connect({ threadId }).pipe(toArray()), {
        defaultValue: [],
      }),
      [],
    );
  } finally {
    await store.close();
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { EventType } from "@ag-ui/client";
import { lastValueFrom, toArray } from "rxjs";
import { SetupAgent, setupMessage } from "../apps/server/src/agent.ts";

test("without a model, chat answers with setup steps instead of failing", async () => {
  const events = await lastValueFrom(
    new SetupAgent()
      .run({
        threadId: "t",
        runId: "r",
        messages: [{ id: "u", role: "user", content: "hi" }],
        tools: [],
        context: [],
        state: {},
        forwardedProps: {},
      })
      .pipe(toArray()),
  );
  assert.deepEqual(
    events.map((event) => event.type),
    [
      EventType.RUN_STARTED,
      EventType.TEXT_MESSAGE_START,
      EventType.TEXT_MESSAGE_CONTENT,
      EventType.TEXT_MESSAGE_END,
      EventType.RUN_FINISHED,
    ],
  );
  assert.equal((events[2] as unknown as { delta: string }).delta, setupMessage);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { EventType } from "@ag-ui/core";
import { from, lastValueFrom, toArray } from "rxjs";
import {
  renderUICatalog,
  repairRenderUI,
  repairRenderUIArgs,
} from "../apps/server/src/engine/render-ui-repair.ts";

// The app's catalog, as it arrives in forwardedProps (trimmed to what the repair reads).
const props = (required: string[], keys: string[]) => ({
  props: { required, properties: Object.fromEntries(keys.map((k) => [k, {}])) },
});
const forwardedProps = {
  copilotkit: {
    ui: {
      "1.0": {
        inlineCatalogs: [
          {
            components: {
              DataTable: props(["columns", "rows"], ["title", "columns", "rows"]),
              KeyValue: props(["rows"], ["title", "rows"]),
              ItemList: props(["items"], ["title", "items"]),
              Checklist: props(["items"], ["title", "items"]),
            },
          },
        ],
      },
    },
  },
};
const catalog = renderUICatalog(forwardedProps);
const args = (component: Record<string, unknown>) =>
  JSON.stringify({
    target: "chat",
    operations: [{ version: "1.0", createSurface: { surfaceId: "s", components: [component] } }],
  });
const componentOf = (json: string) =>
  JSON.parse(json).operations[0].createSurface.components[0].component;

test("a card missing its component type gets the only one that fits its props", () => {
  // What a model sent in practice: a table with no "component".
  const fixed = repairRenderUIArgs(
    args({ id: "root", title: "Food", columns: ["A"], rows: [["x"]] }),
    catalog,
  );
  assert.equal(componentOf(fixed), "DataTable");
  assert.equal(
    componentOf(repairRenderUIArgs(args({ id: "root", rows: [["k", "v"]] }), catalog)),
    "KeyValue",
  );
});

test("ambiguous, complete or unparsable arguments are left alone", () => {
  const ambiguous = args({ id: "root", items: [] }); // ItemList or Checklist
  assert.equal(repairRenderUIArgs(ambiguous, catalog), ambiguous);
  const complete = args({ id: "root", component: "KeyValue", rows: [] });
  assert.equal(repairRenderUIArgs(complete, catalog), complete);
  assert.equal(repairRenderUIArgs('{"operations": [', catalog), '{"operations": [');
});

test("render_ui arguments are held until the call ends; other events pass through", async () => {
  const raw = args({ id: "root", columns: ["A"], rows: [["x"]] });
  const events = [
    { type: EventType.RUN_STARTED },
    { type: EventType.TOOL_CALL_START, toolCallId: "t1", toolCallName: "render_ui" },
    { type: EventType.TOOL_CALL_ARGS, toolCallId: "t1", delta: raw.slice(0, 20) },
    { type: EventType.TOOL_CALL_ARGS, toolCallId: "t1", delta: raw.slice(20) },
    { type: EventType.TOOL_CALL_END, toolCallId: "t1" },
    { type: EventType.TOOL_CALL_START, toolCallId: "t2", toolCallName: "search_web" },
    { type: EventType.TOOL_CALL_ARGS, toolCallId: "t2", delta: "{}" },
    { type: EventType.TOOL_CALL_END, toolCallId: "t2" },
    { type: EventType.RUN_FINISHED },
  ] as never[];
  const out = (await lastValueFrom(repairRenderUI(from(events), catalog).pipe(toArray()))) as {
    type: string;
    toolCallId?: string;
    delta?: string;
  }[];
  const renderArgs = out.filter(
    (e) => e.type === EventType.TOOL_CALL_ARGS && e.toolCallId === "t1",
  );
  assert.equal(renderArgs.length, 1);
  assert.equal(componentOf(renderArgs[0].delta as string), "DataTable");
  assert.deepEqual(
    out.map((e) => e.type),
    [
      "RUN_STARTED",
      "TOOL_CALL_START",
      "TOOL_CALL_ARGS",
      "TOOL_CALL_END",
      "TOOL_CALL_START",
      "TOOL_CALL_ARGS",
      "TOOL_CALL_END",
      "RUN_FINISHED",
    ],
  );
});

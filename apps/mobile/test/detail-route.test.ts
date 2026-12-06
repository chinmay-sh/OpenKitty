import assert from "node:assert/strict";
import test from "node:test";
import type { ActionProposal, Artifact } from "../../../packages/domain/src/index.ts";
import { detailFromRoute, detailRoute } from "../src/detail-route.ts";

const empty = { mail: [], files: [], browsers: [], actions: [] };

test("an id detail round-trips through its URL, newest workspace data first", () => {
  const stale = { id: "a1", title: "Old title" } as ActionProposal;
  const route = detailRoute({ type: "review", action: stale });
  assert.deepEqual(route, { type: "review", params: { id: "a1" } });
  const fresh = { id: "a1", title: "New title" } as ActionProposal;
  assert.deepEqual(detailFromRoute("review", { id: "a1" }, { ...empty, actions: [fresh] }), {
    type: "review",
    action: fresh,
  });
});

test("something opened this session but not in the snapshot still opens; unknown ids don't", () => {
  const file = { id: "f-new", name: "report.pdf" } as Artifact;
  detailRoute({ type: "file", file });
  assert.deepEqual(detailFromRoute("file", { id: "f-new" }, empty), { type: "file", file });
  assert.equal(detailFromRoute("file", { id: "missing" }, empty), null);
  assert.equal(detailFromRoute("nonsense", {}, empty), null);
});

test("drafts travel in the URL and malformed ones are dropped", () => {
  const draft = { to: ["sam@example.com"], subject: "Hi", body: "Hello" };
  const route = detailRoute({ type: "email", draft });
  assert.ok(route);
  const back = detailFromRoute(route.type, route.params, empty);
  assert.equal(back?.type, "email");
  assert.deepEqual(back?.type === "email" && back.draft?.to, ["sam@example.com"]);
  assert.deepEqual(detailFromRoute("email", { draft: "{not json" }, empty), {
    type: "email",
    draft: undefined,
  });
  assert.deepEqual(detailFromRoute("email", { draft: '{"to":["not an email"]}' }, empty), {
    type: "email",
    draft: undefined,
  });
});

test("the delegate form keeps its goal and milestone", () => {
  const route = detailRoute({ type: "delegate", goalId: "g1", milestoneId: "m2" });
  assert.ok(route);
  assert.deepEqual(detailFromRoute(route.type, route.params, empty), {
    type: "delegate",
    goalId: "g1",
    milestoneId: "m2",
  });
  assert.equal(detailRoute({ type: "task", taskId: "t1" }), null);
});

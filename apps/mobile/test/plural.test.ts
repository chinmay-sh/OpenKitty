import assert from "node:assert/strict";
import test from "node:test";
import { everyLabel, plural } from "../src/plural.ts";

test("counts and check intervals read naturally", () => {
  assert.equal(plural(1, "page"), "1 page");
  assert.equal(plural(3, "check"), "3 checks");
  assert.equal(everyLabel(1440), "every day");
  assert.equal(everyLabel(2880), "every 2 days");
  assert.equal(everyLabel(10080), "every week");
  assert.equal(everyLabel(60), "every hour");
  assert.equal(everyLabel(360), "every 6 hours");
  assert.equal(everyLabel(15), "every 15 minutes");
});

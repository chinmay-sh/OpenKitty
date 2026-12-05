import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEngine, resolveEngine } from "../src/dictation-engine.ts";

const all = { live: true, stt: true, phone: true };

test("auto prefers Gemini Live, then phone + server pass, then phone, then server", () => {
  assert.equal(resolveEngine("auto", all).engine, "gemini-live");
  assert.equal(resolveEngine("auto", { ...all, live: false }).engine, "phone-gemini");
  assert.equal(resolveEngine("auto", { live: false, stt: false, phone: true }).engine, "phone");
  assert.equal(resolveEngine("auto", { live: false, stt: true, phone: false }).engine, "server");
  assert.deepEqual(resolveEngine("auto", { live: false, stt: false, phone: false }), {
    engine: null,
    fellBack: false,
  });
  assert.equal(resolveEngine("auto", all).fellBack, false);
});

test("a chosen engine is used when available and falls back with a notice when not", () => {
  assert.deepEqual(resolveEngine("server", all), { engine: "server", fellBack: false });
  assert.deepEqual(resolveEngine("phone", all), { engine: "phone", fellBack: false });
  assert.deepEqual(resolveEngine("gemini-live", { ...all, live: false }), {
    engine: "phone-gemini",
    fellBack: true,
  });
  assert.deepEqual(resolveEngine("phone-gemini", { live: false, stt: false, phone: true }), {
    engine: "phone",
    fellBack: true,
  });
});

test("stored values parse, and the old live switch means auto", () => {
  assert.equal(parseEngine("live"), "auto");
  assert.equal(parseEngine(null), "auto");
  assert.equal(parseEngine("server"), "server");
  assert.equal(parseEngine("gemini-live"), "gemini-live");
});

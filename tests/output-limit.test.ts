import assert from "node:assert/strict";
import { test } from "node:test";
import { outputLimit } from "../apps/server/src/engine/tanstack-agent.ts";

test("OpenAI-compatible requests carry an output limit so gateways do not over-reserve", () => {
  assert.deepEqual(outputLimit("openai/google/gemini-4-hydrogen", {}), { max_output_tokens: 8192 });
  assert.deepEqual(outputLimit("openai/x", { OPENAI_CHAT_COMPLETIONS: "true" }), {
    max_tokens: 8192,
  });
  assert.deepEqual(
    outputLimit("openai/x", { OPENAI_CHAT_COMPLETIONS: "true", OPENAI_MAX_TOKENS: "2048" }),
    { max_tokens: 2048 },
  );
  assert.deepEqual(outputLimit("openai/x", { OPENAI_MAX_TOKENS: "nonsense" }), {
    max_output_tokens: 8192,
  });
  assert.equal(outputLimit("anthropic/claude", {}), undefined);
  assert.equal(outputLimit("google/gemini", {}), undefined);
});

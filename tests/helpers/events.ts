import assert from "node:assert/strict";

/**
 * AG-UI 1.0 widened tool result content to text or content parts; the OpenKitty
 * agents always emit JSON text, so tests check the type before parsing it.
 */
export function jsonResult(event: { content: unknown }) {
  assert.ok(typeof event.content === "string", "Tool result content is not text");
  return JSON.parse(event.content);
}

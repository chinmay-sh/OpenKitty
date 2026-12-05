import assert from "node:assert/strict";
import test from "node:test";
import { normalizeServerUrl } from "../src/server-url.ts";

test("server addresses get a scheme: http for local networks, https otherwise", () => {
  assert.equal(normalizeServerUrl(" https://kitty.example.dev/ "), "https://kitty.example.dev");
  assert.equal(normalizeServerUrl("http://10.0.2.2:8787"), "http://10.0.2.2:8787");
  assert.equal(normalizeServerUrl("192.168.1.5:8787"), "http://192.168.1.5:8787");
  assert.equal(normalizeServerUrl("172.20.0.3:8787"), "http://172.20.0.3:8787");
  assert.equal(normalizeServerUrl("localhost:8787//"), "http://localhost:8787");
  assert.equal(normalizeServerUrl("openkitty.lairfrost.dev"), "https://openkitty.lairfrost.dev");
  assert.equal(normalizeServerUrl("172.32.0.1"), "https://172.32.0.1");
  assert.equal(normalizeServerUrl("  "), "");
});

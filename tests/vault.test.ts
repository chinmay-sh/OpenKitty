import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { createStore } from "../apps/server/src/db.ts";
import { guardTools, heldForConfirmation } from "../apps/server/src/engine/injection-guard.ts";
import {
  credentialDestination,
  normalizeHost,
  redactSecretForms,
  Vault,
} from "../apps/server/src/vault.ts";

const key = randomBytes(32).toString("base64");

test("hosts are normalized and service keys are pinned to their API host", () => {
  assert.equal(normalizeHost("https://API.GitHub.com:443/repos"), "api.github.com");
  assert.equal(normalizeHost("localhost"), null);
  assert.equal(credentialDestination("My GitHub token", "api.github.com"), "api.github.com");
  assert.throws(() => credentialDestination("github", "evil.example.com"), /api\.github\.com/);
});

test("redaction catches plain, URL-encoded and base64 forms", () => {
  const secret = "s3cr3t/value+x";
  const text = `a ${secret} b ${encodeURIComponent(secret)} c ${Buffer.from(secret).toString("base64")}`;
  assert.ok(!redactSecretForms(text, secret, "[T]").includes("s3cr3t"));
});

test("stand-in tokens resolve only in auth headers, over HTTPS, for the bound host", async () => {
  const store = await createStore();
  try {
    const vault = new Vault(store, key);
    await assert.rejects(
      vault.add("o", { label: "Todo", secret: "x", host: "api.todo.dev", confirmedHost: "a.dev" }),
      /Confirm the exact destination host/,
    );
    const entry = await vault.add("o", {
      label: "Todo",
      secret: "real-secret-123",
      host: "https://api.todo.dev/v1",
      confirmedHost: "api.todo.dev",
    });
    assert.equal(entry.host, "api.todo.dev");
    assert.ok(!JSON.stringify(await vault.list("o")).includes("real-secret"));
    assert.ok(!JSON.stringify(await store.list("o", "vault")).includes("real-secret"));

    const auth = { Authorization: `Bearer ${entry.placeholder}` };
    const ok = await vault.prepareRequest("o", {
      url: "https://api.todo.dev/tasks",
      headers: auth,
    });
    assert.equal(ok.headers.Authorization, "Bearer real-secret-123");
    assert.equal(ok.redact("echo real-secret-123"), `echo ${entry.placeholder}`);

    const basic = `Basic ${Buffer.from(`me:${entry.placeholder}`).toString("base64")}`;
    const resolved = await vault.prepareRequest("o", {
      url: "https://api.todo.dev/",
      headers: { Authorization: basic },
    });
    assert.equal(
      Buffer.from(resolved.headers.Authorization.slice(6), "base64").toString(),
      "me:real-secret-123",
    );

    await assert.rejects(
      vault.prepareRequest("o", { url: "https://evil.example.com/", headers: auth }),
      /may only be sent to api\.todo\.dev/,
    );
    await assert.rejects(
      vault.prepareRequest("o", { url: "http://api.todo.dev/", headers: auth }),
      /HTTPS/,
    );
    await assert.rejects(
      vault.prepareRequest("o", { url: `https://api.todo.dev/?k=${entry.placeholder}` }),
      /authentication headers/,
    );
    await assert.rejects(
      vault.prepareRequest("o", {
        url: "https://api.todo.dev/",
        headers: { "X-Note": entry.placeholder },
      }),
      /authentication headers/,
    );
    await assert.rejects(
      vault.prepareRequest("other-owner", { url: "https://api.todo.dev/", headers: auth }),
      /secret token|Unknown/,
    );
    await vault.remove("o", entry.id);
    assert.deepEqual(await vault.list("o"), []);
    await assert.rejects(
      new Vault(store).add("o", { ...entry, secret: "x", confirmedHost: "api.todo.dev" }),
      /TOKEN_ENCRYPTION_KEY/,
    );
  } finally {
    await store.close();
  }
});

test("api_request can chain, but waits after other untrusted reads", async () => {
  const tool = (name: string) => ({ name, execute: async (_args?: unknown) => ({ ok: name }) });
  const guarded = guardTools(
    [tool("api_request"), tool("browse_web")],
    [{ id: "u", role: "user", content: "hi" }],
  );
  const call = (name: string) => guarded.find((t) => t.name === name)?.execute({});
  assert.deepEqual(await call("api_request"), { ok: "api_request" });
  assert.deepEqual(await call("api_request"), { ok: "api_request" });
  await call("browse_web");
  assert.deepEqual(await call("api_request"), heldForConfirmation);
});

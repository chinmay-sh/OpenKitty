import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  accessKeyFromEnv,
  browserWorkerUrl,
  defaultDataDir,
  readConfig,
  shadowedEnvKeys,
} from "../apps/server/src/config.ts";

test("SDK telemetry is disabled by default", async () => {
  await import("../apps/server/src/config.ts");
  assert.equal(process.env.COPILOTKIT_TELEMETRY_DISABLED, "true");
});

test("web search is enabled by default with an explicit opt-out", (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env.WORKSPACE_MODE = "sample";
  process.env.AGENT_BACKEND = "model";
  process.env.HOST = "127.0.0.1";
  delete process.env.WEB_SEARCH_ENABLED;
  assert.equal(readConfig().webSearchEnabled, true);
  for (const value of ["true", "", "1", "TRUE"]) {
    process.env.WEB_SEARCH_ENABLED = value;
    assert.equal(readConfig().webSearchEnabled, true);
  }
  process.env.WEB_SEARCH_ENABLED = "false";
  assert.equal(readConfig().webSearchEnabled, false);
});

test("Jev mode is off by default and validates explicit modes", async () => {
  const { readConfig } = await import("../apps/server/src/config.ts");
  const old = {
    JEV_MODE: process.env.JEV_MODE,
    TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
  };
  try {
    delete process.env.JEV_MODE;
    assert.equal(readConfig().jevMode, "off");
    process.env.JEV_MODE = "sample";
    assert.equal(readConfig().jevMode, "sample");
    process.env.JEV_MODE = "live";
    delete process.env.TYPESAFE_API_KEY;
    assert.throws(() => readConfig(), /TYPESAFE_API_KEY/);
    process.env.TYPESAFE_API_KEY = "fixture-key";
    assert.equal(readConfig().typesafeApiKey, "fixture-key");
    process.env.JEV_MODE = "invalid";
    assert.throws(() => readConfig(), /JEV_MODE/);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("browser worker URL keeps an existing scheme and adds http to host:port", () => {
  assert.equal(browserWorkerUrl(undefined), undefined);
  assert.equal(browserWorkerUrl("  "), undefined);
  assert.equal(browserWorkerUrl("http://127.0.0.1:8790"), "http://127.0.0.1:8790");
  assert.equal(browserWorkerUrl("https://browser.internal:8790"), "https://browser.internal:8790");
  assert.equal(browserWorkerUrl("openfuse-browser-h4fx:8790"), "http://openfuse-browser-h4fx:8790");
});

test("environment variables that override a different .env value are reported by name", () => {
  const file = { OPENAI_API_KEY: "sk-or-file", MODEL: "openai/gpt-5", PORT: "8787", EMPTY: "" };
  const env = { OPENAI_API_KEY: "sk-proj-system", MODEL: "openai/gpt-5", EMPTY: "set" };
  assert.deepEqual(shadowedEnvKeys(file, env), ["OPENAI_API_KEY", "EMPTY"]);
  assert.deepEqual(shadowedEnvKeys(file, {}), []);
});

test("computer provider defaults to Docker and e2b-desktop requires a server-side key", async () => {
  const { readConfig } = await import("../apps/server/src/config.ts");
  const keys = [
    "COMPUTER_PROVIDER",
    "COMPUTER_ENABLED",
    "E2B_API_KEY",
    "COMPUTER_E2B_TEMPLATE",
    "COMPUTER_DEPLOYMENT_ID",
  ];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys.slice(0, 5)) delete process.env[key];
    assert.equal(readConfig().computerProvider, "docker");
    process.env.COMPUTER_DEPLOYMENT_ID = " ";
    assert.equal(readConfig().computerDeploymentId, undefined);
    delete process.env.COMPUTER_DEPLOYMENT_ID;
    process.env.COMPUTER_PROVIDER = "k8s";
    assert.throws(() => readConfig(), /COMPUTER_PROVIDER/);
    process.env.COMPUTER_PROVIDER = "e2b-desktop";
    process.env.COMPUTER_ENABLED = "true";
    process.env.E2B_API_KEY = " ";
    assert.throws(() => readConfig(), /E2B_API_KEY/);
    process.env.E2B_API_KEY = "fixture-key";
    // A team-wide sandbox namespace needs an explicit, unique deployment id.
    assert.throws(() => readConfig(), /COMPUTER_DEPLOYMENT_ID/);
    process.env.COMPUTER_DEPLOYMENT_ID = "fixture-deployment";
    const config = readConfig();
    assert.equal(config.computerProvider, "e2b-desktop");
    assert.equal(config.computerE2bTemplate, "desktop");
    assert.equal(config.e2bApiKey, "fixture-key");
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("OPENKITTY_ACCESS_KEY wins over the OpenFuse name it replaces", () => {
  const key = "k".repeat(24);
  assert.equal(accessKeyFromEnv({ OPENKITTY_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({ OPENKITTY_ACCESS_KEY: key, OPENFUSE_ACCESS_KEY: "old" }), key);
  assert.equal(accessKeyFromEnv({ OPENFUSE_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({}), undefined);
  assert.equal(defaultDataDir, ".openkitty");
});

test("live mode without keys generates them once and keeps them in DATA_DIR", (t) => {
  const previous = { ...process.env };
  const dataDir = mkdtempSync(join(tmpdir(), "openkitty-keys-"));
  t.after(() => {
    process.env = previous;
    rmSync(dataDir, { recursive: true, force: true });
  });
  process.env.WORKSPACE_MODE = "live";
  process.env.HOST = "0.0.0.0";
  process.env.DATA_DIR = dataDir;
  for (const key of ["OPENKITTY_ACCESS_KEY", "OPENFUSE_ACCESS_KEY", "TOKEN_ENCRYPTION_KEY"])
    delete process.env[key];
  const first = readConfig();
  assert.ok((first.accessKey ?? "").length >= 24);
  assert.equal(Buffer.from(first.encryptionKey ?? "", "base64").length, 32);
  assert.equal(first.accessKeyFile, join(dataDir, "access-key"));
  assert.equal(readFileSync(join(dataDir, "access-key"), "utf8"), first.accessKey);
  const second = readConfig();
  assert.equal(second.accessKey, first.accessKey, "the same key survives a restart");
  assert.equal(second.encryptionKey, first.encryptionKey);

  process.env.OPENKITTY_ACCESS_KEY = "x".repeat(30);
  const chosen = readConfig();
  assert.equal(chosen.accessKey, "x".repeat(30), "a configured key wins");
  assert.equal(chosen.accessKeyFile, undefined);
});

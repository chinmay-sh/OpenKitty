import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { after, before, test } from "node:test";
import { ComputerService } from "../apps/server/src/computer.ts";
import { computerNetwork, computerProxyUrl } from "../apps/server/src/computer-backend.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import { allowedHosts, hostAllowed } from "../apps/worker/src/egress.ts";
import { startEgressProxy } from "../apps/worker/src/proxy.ts";
import { config, fixture, ok, sandbox } from "./helpers/computer.ts";

let db: Store;
before(async () => {
  db = await createStore();
});
after(async () => {
  await db.close();
});

const allowlist = { ...config, computerInternet: "allowlist" as const };
const proxied = () => {
  const value = sandbox(true, "owner", allowlist);
  value.HostConfig.NetworkMode = computerNetwork;
  (value.NetworkSettings as { Networks: Record<string, object> }).Networks = {
    [computerNetwork]: {},
  };
  value.Config.Env.push(`HTTP_PROXY=${computerProxyUrl}`, `HTTPS_PROXY=${computerProxyUrl}`);
  return value;
};

test("the allowlist covers listed hosts and their subdomains only", () => {
  const allowed = allowedHosts(" huggingface.co, *.crates.io ");
  assert.ok(hostAllowed(allowed, "github.com"));
  assert.ok(hostAllowed(allowed, "objects.githubusercontent.com"));
  assert.ok(hostAllowed(allowed, "files.pythonhosted.org"));
  assert.ok(hostAllowed(allowed, "huggingface.co"));
  assert.ok(hostAllowed(allowed, "static.crates.io"));
  assert.ok(!hostAllowed(allowed, "evilgithub.com"));
  assert.ok(!hostAllowed(allowed, "github.com.evil.example"));
  assert.ok(!hostAllowed(allowed, "attacker.example"));
});

test("the proxy refuses a public host outside the allowlist before connecting", async () => {
  const proxy = await startEgressProxy(undefined, { allow: (host) => host === "github.com" });
  try {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const url = new URL(proxy.url);
      httpRequest({ host: url.hostname, port: url.port, method: "CONNECT", path: "1.1.1.1:443" })
        .on("connect", (response, socket) => {
          socket.destroy();
          resolve(response.statusCode);
        })
        .on("error", reject)
        .end();
    });
    assert.equal(status, 403);
  } finally {
    await proxy.close();
  }
});

test("allowlist mode creates the computer on the internal network with proxy settings", async () => {
  const f = fixture({ missing: true, config: allowlist });
  await new ComputerService(db, allowlist, f.runner).start("owner");
  const create = f.calls.find((c) => c.args[0] === "container" && c.args[1] === "create");
  assert.ok(create);
  assert.equal(create.args[create.args.indexOf("--network") + 1], computerNetwork);
  assert.ok(create.args.includes(`HTTPS_PROXY=${computerProxyUrl}`));
  const full = fixture({ missing: true, config: { ...config, computerInternet: "full" } });
  await new ComputerService(db, { ...config, computerInternet: "full" }, full.runner).start(
    "owner",
  );
  const open = full.calls.find((c) => c.args[0] === "container" && c.args[1] === "create");
  assert.equal(open?.args[open.args.indexOf("--network") + 1], "bridge");
  assert.ok(!open?.args.some((arg) => arg.startsWith("HTTPS_PROXY=")));
});

test("a computer from another internet setting is refused, then replaced on start", async () => {
  // Created with networking off, now configured for the allowlist.
  const f = fixture({ inspect: sandbox(true, "owner", allowlist), config: allowlist });
  const service = new ComputerService(db, allowlist, f.runner);
  await assert.rejects(service.execute("owner", { command: "pwd" }), /isolation/);
  assert.ok(!f.calls.some((c) => c.args[0] === "exec"));
  await service.start("owner");
  const removed = f.calls.findIndex((c) => c.args.join(" ").startsWith("container rm --force"));
  const created = f.calls.findIndex((c) => c.args[0] === "container" && c.args[1] === "create");
  assert.ok(removed >= 0 && created > removed);
});

test("a proxied computer runs under allowlist, but not with a changed proxy or setting", async () => {
  const f = fixture({ inspect: proxied(), config: allowlist, command: async () => ok("hi") });
  assert.equal(
    (await new ComputerService(db, allowlist, f.runner).execute("owner", { command: "pwd" }))
      .status,
    "succeeded",
  );
  const tampered = proxied();
  tampered.Config.Env.push("HTTPS_PROXY=http://attacker.example:3128");
  const t = fixture({ inspect: tampered, config: allowlist });
  await assert.rejects(
    new ComputerService(db, allowlist, t.runner).execute("owner", { command: "pwd" }),
    /isolation/,
  );
  const off = fixture({ inspect: proxied() });
  await assert.rejects(
    new ComputerService(db, config, off.runner).execute("owner", { command: "pwd" }),
    /isolation/,
  );
});

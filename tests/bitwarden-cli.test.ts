import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BitwardenCli } from "../apps/server/src/bitwarden-cli.ts";

// A stand-in `bw`: login fails twice (vault not reachable yet), then everything works.
const fakeBw = `
const fs = require("node:fs");
const [cmd, ...args] = process.argv.slice(2);
const count = ${JSON.stringify("COUNT")};
if (cmd === "login") {
  const n = fs.existsSync(count) ? Number(fs.readFileSync(count, "utf8")) : 0;
  fs.writeFileSync(count, String(n + 1));
  if (n < 2) { console.error("fetch failed"); process.exit(1); }
} else if (cmd === "unlock") {
  process.stdout.write("session");
} else if (cmd === "serve") {
  const port = Number(args[args.indexOf("--port") + 1]);
  require("node:http").createServer((_, res) => res.end("{}")).listen(port, "127.0.0.1");
  setTimeout(() => process.exit(0), 5000);
}
`;

test("login is retried until the vault is reachable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "fake-bw-"));
  const script = join(dir, "bw.cjs");
  await writeFile(script, fakeBw.replace('"COUNT"', JSON.stringify(join(dir, "count"))));
  let command = join(dir, "bw");
  if (process.platform === "win32") {
    command += ".cmd";
    await writeFile(command, `@node "${script}" %*\r\n`);
  } else {
    await writeFile(command, `#!/bin/sh\nexec node "${script}" "$@"\n`);
    await chmod(command, 0o755);
  }
  const cli = new BitwardenCli({
    clientId: "user.x",
    clientSecret: "secret",
    password: "pw",
    port: 18000 + Math.floor(Math.random() * 1000),
    command,
    retryDelay: 10,
  });
  try {
    await cli.start();
    assert.equal(cli.problem(), undefined);
  } finally {
    await cli.stop();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

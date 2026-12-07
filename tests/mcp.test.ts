import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { createStore, type Store } from "../apps/server/src/db.ts";
import { guardTools, heldForConfirmation } from "../apps/server/src/engine/injection-guard.ts";
import { McpService, mcpToolName } from "../apps/server/src/mcp.ts";

let http: Server;
let url: string;
let store: Store;
const seenAuth: (string | undefined)[] = [];

before(async () => {
  store = await createStore();
  // A stateless MCP server with one tool, like a typical remote tool server.
  http = createServer(async (req, res) => {
    seenAuth.push(req.headers["x-api-key"] as string | undefined);
    const server = new McpServer({ name: "calc", version: "1.0.0" });
    server.tool("add", "Add two numbers", { a: z.number(), b: z.number() }, async ({ a, b }) => ({
      content: [{ type: "text", text: String(a + b) }],
    }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => void transport.close());
    await server.connect(transport);
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    await transport.handleRequest(req, res, body);
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
});
after(async () => {
  await store.close();
  await new Promise((resolve) => http.close(resolve));
});

test("MCP servers are added, tested, exposed as agent tools and callable", async () => {
  const key = randomBytes(32).toString("base64");
  const mcp = new McpService(store, key);
  const server = await mcp.add("o", {
    name: "My Calc",
    url,
    authHeaderName: "X-API-Key",
    authHeaderValue: "calc-secret",
  });
  assert.equal(server.authHeaderName, "X-API-Key");
  assert.ok(
    !JSON.stringify(await mcp.list("o")).includes("calc-secret"),
    "the secret is never listed",
  );
  assert.ok(!JSON.stringify(await store.list("o", "mcp-servers")).includes("calc-secret"));

  const check = await mcp.test("o", server.id);
  assert.deepEqual(check, { ok: true, tools: [{ name: "add", description: "Add two numbers" }] });
  assert.ok(seenAuth.includes("calc-secret"), "the decrypted auth header reaches the server");

  const tools = await mcp.agentTools("o");
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["mcp__my_calc__add"],
  );
  assert.deepEqual(await tools[0].execute({ a: 2, b: 3 }), { result: "5" });

  await mcp.update("o", server.id, { enabled: false });
  assert.deepEqual(await mcp.agentTools("o"), [], "disabled servers offer no tools");
  await mcp.remove("o", server.id);
  assert.deepEqual(await mcp.list("o"), []);
});

test("an unreachable MCP server is reported, and skipped instead of breaking chat", async () => {
  const mcp = new McpService(store);
  const server = await mcp.add("o2", { name: "down", url: "http://127.0.0.1:1/mcp" });
  const check = await mcp.test("o2", server.id);
  assert.equal(check.ok, false);
  assert.match(
    String(check.error),
    /127\.0\.0\.1:1: .+\(SSE fallback: .+\)/,
    "the real reason shows",
  );
  assert.deepEqual(await mcp.agentTools("o2"), []);
  await assert.rejects(mcp.add("o2", { name: "x", url: "ftp://example.com" }), /http/);
  await assert.rejects(
    mcp.add("o2", { name: "x", url, authHeaderValue: "s" }),
    /TOKEN_ENCRYPTION_KEY/,
  );
});

test("the same MCP server added twice doesn't give the agent duplicate tool names", async () => {
  const mcp = new McpService(store);
  await mcp.add("o3", { name: "Calc", url });
  await mcp.add("o3", { name: "Calc", url });
  assert.deepEqual(
    (await mcp.agentTools("o3")).map((tool) => tool.name),
    ["mcp__calc__add"],
  );
});

test("MCP tool names are safe, and the guard treats MCP calls like api_request", async () => {
  assert.equal(
    mcpToolName("Deep Wiki!", "read wiki/structure"),
    "mcp__deep_wiki__read_wiki_structure",
  );
  assert.ok(mcpToolName("x".repeat(80), "y".repeat(80)).length <= 64);
  const tool = (name: string) => ({ name, execute: async (_args?: unknown) => ({ ok: name }) });
  const guarded = guardTools(
    [tool("mcp__calc__add"), tool("browse_web"), tool("add_mcp_server")],
    [{ id: "u", role: "user", content: "hi" }],
  );
  const call = (name: string) => guarded.find((t) => t.name === name)?.execute({});
  assert.deepEqual(await call("mcp__calc__add"), { ok: "mcp__calc__add" });
  assert.deepEqual(await call("mcp__calc__add"), { ok: "mcp__calc__add" }, "MCP calls can chain");
  await call("browse_web");
  assert.deepEqual(await call("mcp__calc__add"), heldForConfirmation, "held after reading the web");
  assert.deepEqual(await call("add_mcp_server"), heldForConfirmation);
});

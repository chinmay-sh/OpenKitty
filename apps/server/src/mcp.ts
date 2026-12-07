import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import project from "../../../package.json" with { type: "json" };
import { decryptSecret, encryptSecret } from "../../../packages/integrations/src/vault.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

interface StoredServer {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  /** Optional auth header; the value is encrypted with TOKEN_ENCRYPTION_KEY. */
  authHeader?: { name: string; value: string };
  createdAt: string;
}
export interface McpServer extends Omit<StoredServer, "authHeader"> {
  authHeaderName?: string;
}
interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

const callTimeoutMs = 30_000;
const listCacheMs = 5 * 60_000;
const maxResultChars = 30_000;

/** Tool names must stay within provider limits (64 chars, [a-zA-Z0-9_-]). */
export function mcpToolName(server: string, tool: string) {
  const clean = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
  return `mcp__${clean(server).slice(0, 20)}__${clean(tool)}`.slice(0, 64);
}
export const isMcpTool = (name: string) => name.startsWith("mcp__");

/** Remote MCP servers (streamable HTTP, falling back to SSE) whose tools the agent can call. */
export class McpService {
  private readonly cache = new Map<string, { at: number; tools: McpTool[] }>();

  constructor(
    private readonly store: Store,
    private readonly encryptionKey?: string,
  ) {}

  private visible({ authHeader, ...server }: StoredServer): McpServer {
    return { ...server, ...(authHeader ? { authHeaderName: authHeader.name } : {}) };
  }

  async list(owner: string): Promise<McpServer[]> {
    return (await this.store.list<StoredServer>(owner, "mcp-servers")).map((s) => this.visible(s));
  }

  async add(
    owner: string,
    input: { name: string; url: string; authHeaderName?: string; authHeaderValue?: string },
  ): Promise<McpServer> {
    const url = new URL(input.url);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new AppError("MCP servers must use an http(s) URL", 422);
    if (url.username || url.password)
      throw new AppError("Put credentials in the auth header, not the URL", 422);
    if (input.authHeaderValue && !this.encryptionKey)
      throw new AppError("Set TOKEN_ENCRYPTION_KEY on the server to store MCP credentials", 409);
    const server: StoredServer = {
      id: randomUUID(),
      name: input.name.trim(),
      url: url.toString(),
      enabled: true,
      createdAt: new Date().toISOString(),
      ...(input.authHeaderValue && this.encryptionKey
        ? {
            authHeader: {
              name: input.authHeaderName?.trim() || "Authorization",
              value: encryptSecret(input.authHeaderValue, this.encryptionKey),
            },
          }
        : {}),
    };
    await this.store.put(owner, "mcp-servers", server);
    return this.visible(server);
  }

  async update(owner: string, id: string, patch: { enabled?: boolean; name?: string }) {
    const updated = await this.store.compareAndSwap<StoredServer>(
      owner,
      "mcp-servers",
      id,
      {},
      patch,
    );
    if (!updated) throw new AppError("MCP server not found", 404);
    this.cache.delete(id);
    return this.visible(updated);
  }

  async remove(owner: string, id: string) {
    if (!(await this.store.take(owner, "mcp-servers", id)))
      throw new AppError("MCP server not found", 404);
    this.cache.delete(id);
  }

  private headers(server: StoredServer): Record<string, string> {
    if (!server.authHeader || !this.encryptionKey) return {};
    return { [server.authHeader.name]: decryptSecret(server.authHeader.value, this.encryptionKey) };
  }

  /** Opens a session, runs `work`, and always closes it. */
  private async session<T>(server: StoredServer, work: (client: Client) => Promise<T>) {
    const signal = AbortSignal.timeout(callTimeoutMs);
    const requestInit = {
      headers: { "User-Agent": `${project.name}/${project.version}`, ...this.headers(server) },
    };
    const url = new URL(server.url);
    const failures: string[] = [];
    for (const makeTransport of [
      () => new StreamableHTTPClientTransport(url, { requestInit }),
      () => new SSEClientTransport(url, { requestInit }),
    ]) {
      const client = new Client({ name: project.name, version: project.version });
      try {
        await client.connect(makeTransport(), { signal, timeout: callTimeoutMs });
      } catch (error) {
        await client.close().catch(() => {});
        if (signal.aborted) throw error;
        failures.push(error instanceof Error ? error.message : String(error));
        continue; // Older servers only speak SSE.
      }
      try {
        return await work(client);
      } finally {
        await client.close().catch(() => {});
      }
    }
    // The streamable HTTP error is usually the telling one (401, 404...); SSE is the old fallback.
    throw new Error(
      `Could not connect to the MCP server at ${url.host}: ${failures[0]} (SSE fallback: ${failures[1]})`,
    );
  }

  private async toolsOf(server: StoredServer, fresh = false): Promise<McpTool[]> {
    const cached = this.cache.get(server.id);
    if (!fresh && cached && Date.now() - cached.at < listCacheMs) return cached.tools;
    const tools = await this.session(server, async (client) => (await client.listTools()).tools);
    this.cache.set(server.id, { at: Date.now(), tools });
    return tools;
  }

  /** Connects and lists tools, so the person (or agent) can check a server works. */
  async test(owner: string, id: string) {
    const server = await this.store.get<StoredServer>(owner, "mcp-servers", id);
    if (!server) throw new AppError("MCP server not found", 404);
    try {
      const tools = await this.toolsOf(server, true);
      return {
        ok: true,
        tools: tools.map((tool) => ({ name: tool.name, description: tool.description ?? "" })),
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 300) : "Connection failed",
      };
    }
  }

  /** Agent tools for every enabled server; a server that is down is skipped, not fatal. */
  async agentTools(owner: string) {
    const servers = (await this.store.list<StoredServer>(owner, "mcp-servers")).filter(
      (s) => s.enabled,
    );
    const lists = await Promise.all(
      servers.map(async (server) => {
        try {
          return (await this.toolsOf(server)).map((tool) => ({
            name: mcpToolName(server.name, tool.name),
            description: `[MCP server "${server.name}"] ${tool.description ?? tool.name}`.slice(
              0,
              1000,
            ),
            parameters: (tool.inputSchema ?? { type: "object", properties: {} }) as never,
            execute: async (args: unknown) => {
              const result = await this.session(server, (client) =>
                client.callTool({
                  name: tool.name,
                  arguments: (args ?? {}) as Record<string, unknown>,
                }),
              );
              const content = Array.isArray(result.content) ? result.content : [];
              const text = content
                .map((part) =>
                  part?.type === "text" ? String(part.text) : `[${part?.type ?? "content"}]`,
                )
                .join("\n")
                .slice(0, maxResultChars);
              return result.isError ? { error: text || "The MCP tool failed" } : { result: text };
            },
          }));
        } catch (error) {
          console.error(
            `[OpenKitty] MCP server "${server.name}" skipped for this reply: ${error instanceof Error ? error.message.slice(0, 300) : "connection failed"}`,
          );
          return [];
        }
      }),
    );
    // The same server added twice (or names that clean to the same tool name) would make every
    // reply fail on duplicate tool names; the first one wins.
    const seen = new Set<string>();
    return lists.flat().filter((tool) => !seen.has(tool.name) && !!seen.add(tool.name));
  }
}

import { useEffect, useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { Button, colors, ErrorNotice, Field, relativeDate, s } from "./ui";
import { useWorkspace } from "./workspace";

interface McpServer {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  authHeaderName?: string;
  createdAt: string;
}

interface McpTool {
  name: string;
  description?: string;
}

/** One server's inline test outcome, kept by server id and shown under its row. */
type McpTest =
  | { state: "running" }
  | { state: "ok"; tools: McpTool[] }
  | { state: "failed"; error: string };

/** The host of a server URL, for a short readable label. */
function urlHost(value: string) {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
}

export function McpSection() {
  const { api } = useWorkspace();
  const [servers, setServers] = useState<McpServer[]>();
  const [tests, setTests] = useState<Record<string, McpTest>>({});
  const [busyId, setBusyId] = useState<string>();
  const [togglingId, setTogglingId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [authHeaderName, setAuthHeaderName] = useState("");
  const [authHeaderValue, setAuthHeaderValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .request<{ servers: McpServer[] }>("/api/mcp")
      .then((result) => {
        if (!cancelled) setServers(result.servers);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api]);
  /** The auth value is a secret; it never lingers in state past a save or a cancel. */
  function clearSecret() {
    setAuthHeaderValue("");
  }
  async function runTest(server: McpServer) {
    setTests((current) => ({ ...current, [server.id]: { state: "running" } }));
    try {
      const result = await api.request<{ ok: boolean; tools?: McpTool[]; error?: string }>(
        `/api/mcp/${server.id}/test`,
        undefined,
        "POST",
      );
      setTests((current) => ({
        ...current,
        [server.id]: result.ok
          ? { state: "ok", tools: result.tools || [] }
          : { state: "failed", error: result.error || "The server could not be reached." },
      }));
    } catch (e) {
      setTests((current) => ({
        ...current,
        [server.id]: { state: "failed", error: e instanceof Error ? e.message : String(e) },
      }));
    }
  }
  async function add() {
    setError("");
    if (!name.trim() || !url.trim()) {
      setError("Add a name and the server URL first.");
      return;
    }
    setBusy(true);
    try {
      const server = await api.request<McpServer>("/api/mcp", {
        name: name.trim(),
        url: url.trim(),
        authHeaderName: authHeaderName.trim() || undefined,
        authHeaderValue: authHeaderValue.trim() || undefined,
      });
      setServers((current) => [...(current || []), server]);
      setAdding(false);
      setName("");
      setUrl("");
      setAuthHeaderName("");
      clearSecret();
      await runTest(server);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function toggle(server: McpServer) {
    setTogglingId(server.id);
    setError("");
    try {
      const updated = await api.request<McpServer>(
        `/api/mcp/${server.id}`,
        { enabled: !server.enabled },
        "PATCH",
      );
      setServers((current) => current?.map((entry) => (entry.id === updated.id ? updated : entry)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTogglingId(undefined);
    }
  }
  async function remove(server: McpServer) {
    setBusyId(server.id);
    setError("");
    try {
      await api.request<{ ok: boolean }>(`/api/mcp/${server.id}`, undefined, "DELETE");
      setServers((current) => current?.filter((entry) => entry.id !== server.id));
      setTests((current) => {
        const next = { ...current };
        delete next[server.id];
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(undefined);
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.muted}>
        Connect MCP servers to give your agent new tools. You can also just ask in chat, e.g. “Add
        the MCP server at https://… and call it Docs”.
      </Text>
      <ErrorNotice error={error} />
      {!servers ? (
        <ActivityIndicator style={{ paddingVertical: 12 }} color={colors.muted} />
      ) : !servers.length ? (
        <Text style={s.muted}>No MCP servers yet.</Text>
      ) : (
        servers.map((server) => {
          const test = tests[server.id];
          return (
            <View
              key={server.id}
              style={{
                gap: 10,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
            >
              <View style={[s.between, { gap: 15 }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[s.text, { flexShrink: 1 }]} numberOfLines={1}>
                    {server.name}
                  </Text>
                  <Text style={s.small}>
                    {urlHost(server.url)} · Added {relativeDate(server.createdAt)}
                  </Text>
                  {!!server.authHeaderName && (
                    <Text style={s.small}>Auth: {server.authHeaderName}</Text>
                  )}
                </View>
                <Switch
                  accessibilityLabel={`Enable ${server.name}`}
                  value={server.enabled}
                  disabled={busyId === server.id || togglingId === server.id}
                  onValueChange={() => void toggle(server)}
                  trackColor={{ false: "#D8DBDE", true: colors.blueDark }}
                />
              </View>
              <View style={[s.row, { gap: 10, flexWrap: "wrap" }]}>
                <Button
                  small
                  busy={test?.state === "running"}
                  disabled={busyId === server.id}
                  onPress={() => void runTest(server)}
                >
                  Test
                </Button>
                <Button
                  small
                  danger
                  busy={busyId === server.id}
                  disabled={togglingId === server.id}
                  onPress={() => void remove(server)}
                >
                  Remove
                </Button>
              </View>
              {test?.state === "ok" && (
                <Text style={[s.small, { color: "#248258" }]}>
                  {test.tools.length
                    ? `Tools: ${test.tools.map((tool) => tool.name).join(", ")}`
                    : "Connected, but the server listed no tools."}
                </Text>
              )}
              {test?.state === "failed" && (
                <Text style={[s.small, { color: colors.danger }]}>{test.error}</Text>
              )}
            </View>
          );
        })
      )}
      {adding ? (
        <View style={{ gap: 12, marginTop: 16 }}>
          <Text style={s.label}>Add MCP server</Text>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Docs" />
          <Field
            label="Server URL"
            value={url}
            onChangeText={setUrl}
            placeholder="https://mcp.example.com/mcp"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Field
            label="Auth header"
            value={authHeaderName}
            onChangeText={setAuthHeaderName}
            placeholder="Authorization"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="Auth value"
            value={authHeaderValue}
            onChangeText={setAuthHeaderValue}
            placeholder="Bearer …"
            secureTextEntry
          />
          <View style={[s.row, { gap: 10, flexWrap: "wrap" }]}>
            <Button primary busy={busy} onPress={() => void add()}>
              Add server
            </Button>
            <Button
              disabled={busy}
              onPress={() => {
                setAdding(false);
                clearSecret();
              }}
            >
              Cancel
            </Button>
          </View>
        </View>
      ) : (
        <Button small onPress={() => setAdding(true)}>
          Add MCP server
        </Button>
      )}
    </View>
  );
}

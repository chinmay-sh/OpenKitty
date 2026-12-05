import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { relativeDate } from "./ui";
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
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Connect MCP servers to give your agent new tools. You can also just ask in chat, e.g. “Add
        the MCP server at https://… and call it Docs”.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {!servers ? (
        <Spinner className="py-3 text-muted-foreground" />
      ) : !servers.length ? (
        <Text className="text-sm text-muted-foreground">No MCP servers yet.</Text>
      ) : (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {servers.map((server, index) => {
            const test = tests[server.id];
            return (
              <View key={server.id}>
                <View className="flex-row items-center gap-3 px-3.5 py-3">
                  <View className="flex-1 gap-1">
                    <Text numberOfLines={1} className="text-[16px] font-medium text-foreground">
                      {server.name}
                    </Text>
                    <Text className="text-[13px] text-muted-foreground">
                      {urlHost(server.url)} · Added {relativeDate(server.createdAt)}
                    </Text>
                    {!!server.authHeaderName && (
                      <Text className="text-[13px] text-muted-foreground">
                        Auth: {server.authHeaderName}
                      </Text>
                    )}
                  </View>
                  <Switch
                    accessibilityLabel={`Enable ${server.name}`}
                    value={server.enabled}
                    disabled={busyId === server.id || togglingId === server.id}
                    onValueChange={() => void toggle(server)}
                  />
                </View>
                <View className="flex-row flex-wrap items-center gap-2.5 px-3.5 pb-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => void runTest(server)}
                    isDisabled={busyId === server.id}
                  >
                    {test?.state === "running" && <ButtonSpinner className="text-foreground" />}
                    <ButtonText>Test</ButtonText>
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onPress={() => void remove(server)}
                    isDisabled={togglingId === server.id}
                  >
                    {busyId === server.id && <ButtonSpinner className="text-white" />}
                    <ButtonText>Remove</ButtonText>
                  </Button>
                </View>
                {test?.state === "ok" && (
                  <View className="mx-3.5 mb-3 rounded-xl bg-muted p-3">
                    <Text className="text-[13px] text-muted-foreground">
                      {test.tools.length
                        ? `Tools: ${test.tools.map((tool) => tool.name).join(", ")}`
                        : "Connected, but the server listed no tools."}
                    </Text>
                  </View>
                )}
                {test?.state === "failed" && (
                  <View className="mx-3.5 mb-3 rounded-xl bg-muted p-3">
                    <Text className="text-[13px] text-muted-foreground">{test.error}</Text>
                  </View>
                )}
                {index < servers.length - 1 && <View className="h-px bg-border" />}
              </View>
            );
          })}
        </View>
      )}
      {adding ? (
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Add MCP server</Text>
          <Field label="Name">
            <Input className="h-12 rounded-xl">
              <InputField value={name} onChangeText={setName} placeholder="Docs" />
            </Input>
          </Field>
          <Field label="Server URL">
            <Input className="h-12 rounded-xl">
              <InputField
                value={url}
                onChangeText={setUrl}
                placeholder="https://mcp.example.com/mcp"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </Input>
          </Field>
          <Field label="Auth header">
            <Input className="h-12 rounded-xl">
              <InputField
                value={authHeaderName}
                onChangeText={setAuthHeaderName}
                placeholder="Authorization"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Input>
          </Field>
          <Field label="Auth value">
            <Input className="h-12 rounded-xl">
              <InputField
                value={authHeaderValue}
                onChangeText={setAuthHeaderValue}
                placeholder="Bearer …"
                secureTextEntry
              />
            </Input>
          </Field>
          <View className="flex-row flex-wrap items-center gap-2.5">
            <Button
              size="lg"
              className="h-12 rounded-xl"
              onPress={() => void add()}
              isDisabled={busy}
            >
              {busy && <ButtonSpinner className="text-primary-foreground" />}
              <ButtonText>Add server</ButtonText>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl"
              isDisabled={busy}
              onPress={() => {
                setAdding(false);
                clearSecret();
              }}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
          </View>
        </View>
      ) : (
        <Button className="self-start px-5" onPress={() => setAdding(true)}>
          <ButtonText>Add MCP server</ButtonText>
        </Button>
      )}
    </VStack>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <VStack className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      {children}
    </VStack>
  );
}

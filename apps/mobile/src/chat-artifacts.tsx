import { useRenderTool } from "@copilotkit/react-native/headless";
import { FileCode2, FileText } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { z } from "zod";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { AssistantResponse } from "./assistant-response";
import HtmlFrame from "./HtmlFrame";
import { useWorkspace } from "./workspace";

type ChatArtifact = { id: string; kind: "html" | "markdown"; title: string; content: string };
const displayParameters = z.record(z.string(), z.unknown());
const resultSchema = z.object({
  artifactId: z.string(),
  kind: z.enum(["html", "markdown"]),
  title: z.string(),
});
// Tool results can arrive as JSON text.
const readResult = (result: unknown) => {
  if (typeof result !== "string") return resultSchema.safeParse(result);
  try {
    return resultSchema.safeParse(JSON.parse(result));
  } catch {
    return resultSchema.safeParse(null);
  }
};

function ChatArtifactCard({ result, loading }: { result: unknown; loading: boolean }) {
  const c = usePalette();
  const { api } = useWorkspace();
  const [artifact, setArtifact] = useState<ChatArtifact>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = readResult(result);
  if (loading)
    return (
      <View className="w-full flex-row items-center gap-2.5 rounded-2xl border border-border bg-card p-3.5">
        <ActivityIndicator size="small" color={c.primary} />
        <Text className="text-sm text-muted-foreground">Making it…</Text>
      </View>
    );
  if (!parsed.success) return null;
  const { artifactId, kind, title } = parsed.data;
  async function toggle() {
    if (artifact) return setArtifact(undefined);
    setBusy(true);
    setError("");
    try {
      setArtifact(await api.request<ChatArtifact>(`/api/artifacts/${artifactId}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const Icon = kind === "html" ? FileCode2 : FileText;
  return (
    <View className="w-full gap-3 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <Icon size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text numberOfLines={2} className="text-[15px] font-semibold text-foreground">
            {title}
          </Text>
          <Text className="text-xs text-muted-foreground">
            {kind === "html" ? "Page" : "Document"}
          </Text>
        </View>
      </View>
      {error ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{error}</Text>
        </View>
      ) : null}
      {artifact &&
        (artifact.kind === "html" ? (
          <HtmlFrame html={artifact.content} title={artifact.title} />
        ) : (
          <AssistantResponse content={artifact.content} />
        ))}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void toggle()}
        className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80 ${busy ? "opacity-50" : ""}`}
      >
        {busy && <ActivityIndicator size="small" color={c.foreground} />}
        <Text className="text-sm font-medium text-foreground">{artifact ? "Close" : "Open"}</Text>
      </Pressable>
    </View>
  );
}

/** Chat cards for artifacts the agent makes with create_artifact / update_artifact. */
export function ChatArtifactTools() {
  useRenderTool({
    name: "create_artifact",
    parameters: displayParameters,
    render: ({ result, status }) => (
      <ChatArtifactCard result={result} loading={status !== "complete"} />
    ),
  });
  useRenderTool({
    name: "update_artifact",
    parameters: displayParameters,
    render: ({ result, status }) => (
      <ChatArtifactCard result={result} loading={status !== "complete"} />
    ),
  });
  return null;
}

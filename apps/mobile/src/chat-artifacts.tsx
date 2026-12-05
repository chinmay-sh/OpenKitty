import { useRenderTool } from "@copilotkit/react-native/headless";
import { FileCode2, FileText } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { z } from "zod";
import { AssistantResponse } from "./assistant-response";
import HtmlFrame from "./HtmlFrame";
import { Button, Card, Chip, colors, ErrorNotice, s } from "./ui";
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
  const { api } = useWorkspace();
  const [artifact, setArtifact] = useState<ChatArtifact>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = readResult(result);
  if (loading)
    return (
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator color={colors.blueDark} />
        <Text style={s.muted}>Making it…</Text>
      </Card>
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
    <Card style={{ gap: 12, backgroundColor: colors.card }}>
      <View style={s.between}>
        <View style={[s.row, { gap: 8, flex: 1 }]}>
          <Icon size={18} color={colors.text} />
          <Text style={[s.heading, { flex: 1 }]} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <Chip>{kind === "html" ? "Page" : "Document"}</Chip>
      </View>
      <ErrorNotice error={error} />
      {artifact &&
        (artifact.kind === "html" ? (
          <HtmlFrame html={artifact.content} title={artifact.title} />
        ) : (
          <AssistantResponse content={artifact.content} />
        ))}
      <Button small busy={busy} onPress={() => void toggle()}>
        {artifact ? "Close" : "Open"}
      </Button>
    </Card>
  );
}

/** Chat cards for artifacts the agent makes with create_artifact / update_artifact. */
export function ChatArtifactTools() {
  useRenderTool({
    name: "create_artifact",
    description: "Show a page or document the agent made",
    parameters: displayParameters,
    render: ({ result, status }) => (
      <ChatArtifactCard result={result} loading={status !== "complete"} />
    ),
  });
  useRenderTool({
    name: "update_artifact",
    description: "Show a page or document the agent changed",
    parameters: displayParameters,
    render: ({ result, status }) => (
      <ChatArtifactCard result={result} loading={status !== "complete"} />
    ),
  });
  return null;
}

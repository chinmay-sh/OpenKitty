import { ChevronRight, FileText } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import type { Artifact, BrowserSession } from "../../../packages/domain/src";
import type { AgentArtifact, AgentTask } from "../../../packages/domain/src/agent";
import { ArtifactCard, TaskCard } from "./agent-ui";
import { BrowserThreadCard } from "./computer";
import { useWorkspace } from "./workspace";

export function FileThreadCard({ file }: { file: Artifact }) {
  const c = usePalette();
  const { open } = useWorkspace();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open PDF: ${file.name}`}
      onPress={() => open({ type: "file", file })}
      className="w-full max-w-[440px] gap-3 rounded-2xl border border-border bg-card p-3.5 active:opacity-80"
    >
      <View className="gap-3 rounded-xl bg-muted p-4">
        <Text className="text-lg font-semibold text-foreground">
          {file.name.replace(/\.pdf$/i, "")}
        </Text>
        {file.fields?.length ? (
          file.fields.slice(0, 4).map((field) => (
            <View key={field.name} className="gap-1 border-b border-border pb-2">
              <Text className="text-[10px] font-medium uppercase text-muted-foreground">
                {field.name.replace(/_/g, " ")}
              </Text>
              <Text className="text-xs text-foreground">{field.value || "—"}</Text>
            </View>
          ))
        ) : (
          <Text className="text-sm text-muted-foreground">
            {file.pageCount} {file.pageCount === 1 ? "page" : "pages"} · Tap to read the document
          </Text>
        )}
      </View>
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <FileText size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text numberOfLines={2} className="text-[15px] font-semibold text-foreground">
            {file.name}
          </Text>
          <Text className="text-xs text-muted-foreground">PDF</Text>
        </View>
        <ChevronRight size={18} color={c.mutedForeground} />
      </View>
    </Pressable>
  );
}
/** Hydrates task-linked artifacts by ID on replay; signed URLs are never stored in messages. */
export function TaskThreadCard({ task }: { task: AgentTask }) {
  const { api } = useWorkspace();
  const [detail, setDetail] = useState<{
    artifacts: AgentArtifact[];
    files: Artifact[];
    browsers: BrowserSession[];
  }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void api
      .request<{ artifacts: AgentArtifact[]; files: Artifact[]; browsers: BrowserSession[] }>(
        `/api/agent/tasks/${task.id}`,
      )
      .then((result) => {
        if (active) {
          setDetail(result);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [api, task.id, task.updatedAt, attempt]);
  return (
    <View className="gap-3">
      <TaskCard task={task} compact />
      {detail?.browsers.map((browser) => (
        <BrowserThreadCard key={browser.id} browser={browser} />
      ))}
      {[...(detail?.files || [])]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 1)
        .map((file) => (
          <FileThreadCard key={file.id} file={file} />
        ))}
      {detail?.artifacts.map((artifact) => (
        <ArtifactCard key={artifact.id} artifact={artifact} />
      ))}
      {error ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{error}</Text>
        </View>
      ) : null}
      {!!error && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt((value) => value + 1)}
          className="min-h-11 items-center justify-center self-start rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
        >
          <Text className="text-sm font-medium text-foreground">Reload task results</Text>
        </Pressable>
      )}
    </View>
  );
}

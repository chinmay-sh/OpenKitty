import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Stack } from "expo-router";
import { ChevronRight, FileText, Upload } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, View } from "react-native";
import { Page } from "@/components/app/page";
import { Text } from "@/components/ui/text";
import { API_URL } from "@/src/api";
import { relativeDate } from "@/src/relative-date";
import { usePalette } from "@/src/theme/palette";
import { Empty, ErrorNotice } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";
import type { Artifact } from "../../../packages/domain/src";

/** Your PDFs: imported, saved from mail, or downloaded by the agent's browser. */
export default function FilesScreen() {
  const { workspace: w, api, refresh, open } = useWorkspace();
  const c = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload() {
    setError("");
    setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      let artifact: Artifact;
      if (Platform.OS === "web") {
        const form = new FormData();
        if (!file.file)
          throw new Error("The selected file could not be read. Please choose it again.");
        form.append("file", file.file, file.name);
        artifact = await api.request<Artifact>("/api/files", form);
      } else {
        const uploaded = await FileSystem.uploadAsync(`${API_URL}/api/files`, file.uri, {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: "file",
          mimeType: "application/pdf",
          headers: { Authorization: `Bearer ${api.token}` },
        });
        const payload = JSON.parse(uploaded.body);
        if (uploaded.status < 200 || uploaded.status >= 300)
          throw new Error(payload.error || "Could not import this PDF.");
        artifact = payload;
      }
      await refresh();
      open({ type: "file", file: artifact });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const files = [...w.files].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Page>
      <Stack.Screen options={{ title: "Documents" }} />
      <View className="gap-4">
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void upload()}
          className="flex-row items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 active:opacity-80"
        >
          {busy ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : (
            <Upload size={18} color={c.primaryForeground} />
          )}
          <Text className="text-[15px] font-semibold text-primary-foreground">Import a PDF</Text>
        </Pressable>
        <ErrorNotice error={error} />
        {files.length ? (
          <View className="overflow-hidden rounded-2xl border border-border bg-card">
            {files.map((f, i) => (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${f.name}`}
                onPress={() => open({ type: "file", file: f })}
                className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-muted ${i ? "border-t border-border" : ""}`}
              >
                <View className="h-11 w-9 items-center justify-center rounded-md border border-border bg-background">
                  <FileText size={16} color={c.primary} />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text numberOfLines={1} className="text-[15px] font-medium text-foreground">
                    {f.name}
                  </Text>
                  <Text numberOfLines={1} className="text-xs text-muted-foreground">
                    {f.pageCount} {f.pageCount === 1 ? "page" : "pages"} ·{" "}
                    {Math.max(1, Math.round(f.size / 1024))} KB · {f.source} ·{" "}
                    {relativeDate(f.createdAt)}
                  </Text>
                </View>
                <ChevronRight size={18} color={c.mutedForeground} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Empty
            icon={FileText}
            title="Your documents live here"
            detail="Import a PDF or open a mail attachment to read, fill supported form fields, and share a copy."
          />
        )}
      </View>
    </Page>
  );
}

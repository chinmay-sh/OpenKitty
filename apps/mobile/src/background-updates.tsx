import { ArrowRight, Bell, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { useAgentWorkspace } from "./agent-workspace";
import { resultSummary } from "./ui";
import { useWorkspace } from "./workspace";

export function BackgroundUpdates() {
  const c = usePalette();
  const { data, mutate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const updates = data?.notifications.filter((item) => !item.read && item.taskId) || [];
  const update = updates[0];
  if (!update || data?.identity.showChatUpdates === false) return null;
  async function dismiss() {
    if (!update) return;
    setBusy(true);
    try {
      await mutate(`/notifications/${update.id}/read`, {});
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="w-full gap-3 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <Bell size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text numberOfLines={2} className="text-[15px] font-semibold text-foreground">
            {update.title}
          </Text>
          <Text className="text-xs text-muted-foreground">An update for you</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss background update"
          disabled={busy}
          onPress={() => void dismiss()}
          hitSlop={10}
          className="h-11 w-11 items-center justify-center active:opacity-70"
        >
          <X size={16} color={c.mutedForeground} />
        </Pressable>
      </View>
      <Text className="text-sm leading-5 text-muted-foreground">{resultSummary(update.body)}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={() => update.taskId && open({ type: "task", taskId: update.taskId })}
          className="min-h-11 flex-row items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 active:opacity-80"
        >
          <ArrowRight size={15} color={c.primaryForeground} />
          <Text className="text-sm font-semibold text-primary-foreground">View task</Text>
        </Pressable>
        {updates.length > 1 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => open({ type: "notifications" })}
            className="min-h-11 justify-center rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
          >
            <Text className="text-sm font-medium text-foreground">
              {updates.length - 1} more updates
            </Text>
          </Pressable>
        )}
      </View>
      {error ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

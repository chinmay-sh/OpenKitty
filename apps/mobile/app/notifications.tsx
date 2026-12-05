import { Bell, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Page } from "@/components/app/page";
import { Text } from "@/components/ui/text";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { relativeDate } from "@/src/relative-date";
import { usePalette } from "@/src/theme/palette";
import { Empty, ErrorNotice } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

/** Results, changes and requests from the agent; opening one marks it read. */
export default function NotificationsScreen() {
  const { data, mutate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const c = usePalette();
  const [error, setError] = useState("");
  async function read(id: string, taskId?: string) {
    try {
      await mutate(`/notifications/${id}/read`, {});
      if (taskId) open({ type: "task", taskId });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const items = [...(data?.notifications || [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  return (
    <Page>
      <View className="gap-3">
        <ErrorNotice error={error} />
        {items.map((item, index) => (
          <Animated.View key={item.id} entering={FadeInDown.delay(index * 40).duration(320)}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? "" : "New: "}${item.title}`}
              onPress={() => void read(item.id, item.taskId)}
              className={`flex-row gap-3 rounded-2xl border p-4 active:opacity-80 ${
                item.read ? "border-border bg-card" : "border-primary/20 bg-accent"
              }`}
            >
              <View className="pt-1.5">
                <View
                  className={`h-2 w-2 rounded-full ${item.read ? "bg-transparent" : "bg-primary"}`}
                />
              </View>
              <View className="flex-1 gap-1">
                <View className="flex-row items-start justify-between gap-2">
                  <Text className="flex-1 text-[15px] font-semibold text-foreground">
                    {item.title}
                  </Text>
                  <Text className="text-xs text-muted-foreground">
                    {relativeDate(item.createdAt)}
                  </Text>
                </View>
                <Text className="text-sm leading-5 text-muted-foreground">{item.body}</Text>
                {!!item.taskId && (
                  <View className="mt-1 flex-row items-center gap-1">
                    <Text className="text-sm font-medium text-primary">View task</Text>
                    <ChevronRight size={15} color={c.primary} />
                  </View>
                )}
              </View>
            </Pressable>
          </Animated.View>
        ))}
        {!items.length && (
          <Empty
            icon={Bell}
            title="You're all caught up"
            detail="Results, meaningful changes and requests for your input will appear here."
          />
        )}
      </View>
    </Page>
  );
}

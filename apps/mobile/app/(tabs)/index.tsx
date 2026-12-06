import { router } from "expo-router";
import { Bell, MessagesSquare } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { AgentStatus } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { ChatScreen } from "@/src/chat";
import { useFuseThread } from "@/src/state/threads";
import { useChatPrompt } from "@/src/state/workspace-provider";
import { usePalette } from "@/src/theme/palette";
import { Button, ErrorNotice, Mascot } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

/** The Chat tab: the current conversation (main chat or a side chat) under the agent's header. */
export default function ChatTab() {
  const insets = useSafeAreaInsets();
  const { workspace, open } = useWorkspace();
  const { data } = useAgentWorkspace();
  const {
    selection,
    visited,
    mainId,
    loading,
    error,
    retry,
    enabled: richThreads,
  } = useFuseThread();
  const c = usePalette();
  const prompt = useChatPrompt();
  const unread =
    (data?.notifications.filter((n) => !n.read).length || 0) +
    workspace.actions.filter((a) => a.status === "awaiting_review").length;
  const activeTask =
    data?.tasks.find((t) => t.status === "waiting_approval" || t.status === "waiting_input") ||
    data?.tasks.find((t) => t.status === "running");
  const status = activeTask
    ? activeTask.status === "waiting_approval"
      ? `Ready to review · ${activeTask.title}`
      : activeTask.status === "waiting_input"
        ? `Needs your input · ${activeTask.title}`
        : activeTask.plan.find((step) => step.status === "running")?.title || activeTask.title
    : data?.tasks.some((t) => t.status === "queued")
      ? "Picking up your next task…"
      : selection.id !== mainId && richThreads
        ? "Side chat"
        : "Here when you need me";
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center gap-2 px-3">
        <HeaderButton label="Chats" onPress={() => router.push("/chats")}>
          <MessagesSquare size={21} color={c.foreground} />
        </HeaderButton>
        <Pressable
          accessibilityRole="button"
          // No custom name: screen readers and voice control use the visible text.
          accessibilityHint="Opens your tasks"
          onPress={() => router.navigate("/tasks")}
          className="flex-1 flex-row items-center justify-center gap-2"
        >
          <Mascot size={30} variant={data?.identity.avatar} />
          <View className="shrink">
            <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
              {data?.identity.name || "OpenKitty"}
            </Text>
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              {status}
            </Text>
          </View>
        </Pressable>
        <HeaderButton
          label={`Notifications, ${unread} unread or pending`}
          onPress={() => open({ type: "notifications" })}
        >
          <Bell size={21} color={c.foreground} />
          {unread > 0 && (
            <View className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
          )}
        </HeaderButton>
      </View>
      <View className="flex-1 px-4">
        <AgentStatus />
        {richThreads ? (
          <>
            <ErrorNotice error={error} />
            {error ? (
              <Button onPress={retry}>Retry main chat</Button>
            ) : loading ? (
              <ActivityIndicator accessibilityLabel="Loading your chat" color={c.primary} />
            ) : null}
            {visited.map((thread) => (
              // Every visited chat stays mounted, so a reply keeps streaming while you look elsewhere.
              <View
                key={thread.id}
                style={{ display: selection.id === thread.id ? "flex" : "none", flex: 1 }}
              >
                <ChatScreen
                  thread={thread}
                  active={selection.id === thread.id}
                  prompt={selection.id === thread.id ? prompt : undefined}
                />
              </View>
            ))}
          </>
        ) : (
          <ChatScreen active prompt={prompt} />
        )}
      </View>
    </View>
  );
}

function HeaderButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      className="h-11 w-11 items-center justify-center rounded-full active:bg-muted"
    >
      {children}
    </Pressable>
  );
}

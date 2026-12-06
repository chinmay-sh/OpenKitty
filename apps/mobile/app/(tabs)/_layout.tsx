import { Tabs } from "expo-router";
import { CircleUserRound, ListChecks, MessageCircle, Monitor, Sparkles } from "lucide-react-native";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { usePalette } from "@/src/theme/palette";
import { useWorkspace } from "@/src/workspace";

export default function TabsLayout() {
  const c = usePalette();
  const { workspace } = useWorkspace();
  const { data } = useAgentWorkspace();
  // Things waiting on you: approvals, and tasks that need an answer.
  const waiting =
    workspace.actions.filter((a) => a.status === "awaiting_review").length +
    (data?.tasks.filter((t) => t.status === "waiting_approval" || t.status === "waiting_input")
      .length || 0);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.mutedForeground,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
        // Leave height and padding to the navigator: it adds the bottom inset for the system bar.
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border },
        sceneStyle: { backgroundColor: c.background },
        // The keyboard covers the tab bar anyway; hiding it lets the chat box sit right on top.
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Chat",
          tabBarIcon: ({ color, size }) => <MessageCircle color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: "Tasks",
          tabBarIcon: ({ color, size }) => <ListChecks color={color} size={size} />,
          tabBarBadge: waiting || undefined,
          tabBarBadgeStyle: { backgroundColor: c.primary, fontSize: 11 },
        }}
      />
      <Tabs.Screen
        name="plans"
        options={{
          title: "Plans",
          tabBarIcon: ({ color, size }) => <Sparkles color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="computer"
        options={{
          title: "Computer",
          tabBarIcon: ({ color, size }) => <Monitor color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="you"
        options={{
          title: "You",
          tabBarIcon: ({ color, size }) => <CircleUserRound color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

import { router } from "expo-router";
import { ChevronRight, Hand, ListChecks, Plus, Receipt } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Page } from "@/components/app/page";
import { TaskRow } from "@/components/app/tasks/task-row";
import { Text } from "@/components/ui/text";
import { AgentStatus } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { usePalette } from "@/src/theme/palette";
import { Empty } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

const finished = ["succeeded", "failed", "cancelled"];

export default function TasksTab() {
  const { workspace, open } = useWorkspace();
  const { data } = useAgentWorkspace();
  const c = usePalette();
  const [view, setView] = useState<"active" | "done">("active");
  const tasks = [...(data?.tasks || [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const waitingTasks = tasks.filter(
    (t) => t.status === "waiting_approval" || t.status === "waiting_input",
  );
  const reviews = workspace.actions.filter((a) => a.status === "awaiting_review");
  // Scheduled and repeating jobs (not page watches, which live under Plans → Tracking).
  const upcoming = tasks
    .filter((t) => t.status === "scheduled" && t.schedule)
    .sort((a, b) => (a.nextRunAt ?? "").localeCompare(b.nextRunAt ?? ""));
  const shown = tasks.filter(
    (t) =>
      !upcoming.includes(t) &&
      (view === "done" ? finished.includes(t.status) : !finished.includes(t.status)),
  );
  return (
    <Page title="Tasks">
      <View className="gap-6">
        <AgentStatus />
        <Pressable
          accessibilityRole="button"
          onPress={() => open({ type: "delegate" })}
          className="flex-row items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 active:opacity-80"
        >
          <Plus size={18} color={c.primaryForeground} />
          <Text className="text-[15px] font-semibold text-primary-foreground">Delegate a task</Text>
        </Pressable>

        {(reviews.length > 0 || waitingTasks.length > 0) && (
          <View className="gap-3">
            <SectionTitle>Needs you</SectionTitle>
            {reviews.map((action) => (
              <Pressable
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={`Review: ${action.title}`}
                onPress={() => open({ type: "review", action })}
                className="flex-row items-center gap-3 rounded-2xl bg-warm p-4 active:opacity-80"
              >
                <Hand size={18} color={c.warmForeground} />
                <View className="flex-1">
                  <Text className="text-[15px] font-semibold text-foreground">{action.title}</Text>
                  <Text className="text-xs text-warm-foreground">Waiting for your approval</Text>
                </View>
                <ChevronRight size={18} color={c.warmForeground} />
              </Pressable>
            ))}
            {waitingTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onPress={() => open({ type: "task", taskId: task.id })}
              />
            ))}
          </View>
        )}

        {upcoming.length > 0 && (
          <View className="gap-3">
            <SectionTitle>Upcoming</SectionTitle>
            {upcoming.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onPress={() => open({ type: "task", taskId: task.id })}
              />
            ))}
          </View>
        )}

        <View className="gap-3">
          <View accessibilityRole="tablist" className="flex-row rounded-xl bg-muted p-1">
            {(
              [
                ["active", "In progress"],
                ["done", "Finished"],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === id }}
                onPress={() => setView(id)}
                className={`flex-1 items-center rounded-lg py-2 ${view === id ? "bg-card" : ""}`}
              >
                <Text
                  className={`text-sm ${view === id ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          {shown.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              onPress={() => open({ type: "task", taskId: task.id })}
            />
          ))}
          {!shown.length && (
            <Empty
              icon={ListChecks}
              title={view === "done" ? "Nothing finished yet" : "Nothing in progress"}
              detail="Delegate a task here or in Chat. Its plan, progress and results stay here."
            />
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/activity")}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
        >
          <Receipt size={18} color={c.foreground} />
          <View className="flex-1">
            <Text className="text-[15px] font-medium text-foreground">Reviews & receipts</Text>
            <Text className="text-xs text-muted-foreground">
              Everything your agent proposed or did
            </Text>
          </View>
          <ChevronRight size={18} color={c.mutedForeground} />
        </Pressable>
      </View>
    </Page>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </Text>
  );
}

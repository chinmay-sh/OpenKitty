import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock3,
  Hand,
  Loader2,
  PauseCircle,
  XCircle,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { scheduleText } from "@/src/schedule-text";
import { resultSummary } from "@/src/ui";
import type { AgentTask, TaskStatus } from "../../../../../packages/domain/src/agent";

/** Icon, colour and label per task status; fixed hues that read in light and dark. */
const statusLook: Record<TaskStatus, { icon: typeof CheckCircle2; tint: string; label: string }> = {
  queued: { icon: CircleDashed, tint: "#71717A", label: "Queued" },
  running: { icon: Loader2, tint: "#2D7FF9", label: "Working" },
  waiting_approval: { icon: Hand, tint: "#D97706", label: "Ready to review" },
  waiting_input: { icon: Hand, tint: "#D97706", label: "Needs your input" },
  scheduled: { icon: Clock3, tint: "#8B5CF6", label: "Scheduled" },
  paused: { icon: PauseCircle, tint: "#71717A", label: "Paused" },
  succeeded: { icon: CheckCircle2, tint: "#16A34A", label: "Done" },
  failed: { icon: AlertCircle, tint: "#DC2626", label: "Failed" },
  cancelled: { icon: XCircle, tint: "#71717A", label: "Cancelled" },
};

export function TaskRow({ task, onPress }: { task: AgentTask; onPress: () => void }) {
  const look = statusLook[task.status];
  const Icon = look.icon;
  const done = task.plan.filter((step) => step.status === "succeeded").length;
  const next = task.plan.find((step) => ["running", "waiting"].includes(step.status));
  const summary = task.question || task.error || resultSummary(task.result || next?.title || "");
  // A task waiting for its next scheduled run shows when, instead of step progress.
  const when = task.status === "scheduled" ? scheduleText(task) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${task.title}, ${look.label}`}
      onPress={onPress}
      className="gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
    >
      <View className="flex-row items-center gap-3">
        <View
          className="h-9 w-9 items-center justify-center rounded-xl"
          style={{ backgroundColor: `${look.tint}1F` }}
        >
          <Icon size={18} color={look.tint} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text numberOfLines={2} className="text-[15px] font-semibold text-foreground">
            {task.title}
          </Text>
          <Text className="text-xs text-muted-foreground">
            <Text className="text-xs font-medium" style={{ color: look.tint }}>
              {look.label}
            </Text>
            {when
              ? ` · ${when}`
              : task.plan.length
                ? ` · ${done} of ${task.plan.length} steps`
                : ""}
          </Text>
        </View>
        <ChevronRight size={18} color="#A1A1AA" />
      </View>
      {task.plan.length > 0 && task.status !== "succeeded" && !when && (
        <View className="h-1.5 overflow-hidden rounded-full bg-muted">
          <View
            className="h-1.5 rounded-full bg-primary"
            style={{ width: `${Math.round((done / task.plan.length) * 100)}%` }}
          />
        </View>
      )}
      {!!summary && (
        <Text numberOfLines={3} className="text-sm leading-5 text-muted-foreground">
          {summary}
        </Text>
      )}
    </Pressable>
  );
}

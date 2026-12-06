import { type AgentTask, repeatLabel } from "../../../packages/domain/src/agent";

/** "Tomorrow 9:00 AM · Every week" for a scheduled task's next run, or null when it has none. */
export function scheduleText(
  task: Pick<AgentTask, "schedule" | "nextRunAt">,
  now = new Date(),
): string | null {
  if (!task.schedule || !task.nextRunAt) return null;
  const at = new Date(task.nextRunAt);
  if (Number.isNaN(at.getTime())) return null;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day =
    at.toDateString() === now.toDateString()
      ? "Today"
      : at.toDateString() === tomorrow.toDateString()
        ? "Tomorrow"
        : at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} ${time} · ${repeatLabel(task.schedule.repeat)}`;
}

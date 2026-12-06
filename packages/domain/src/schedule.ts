import { z } from "zod";

export const repeatValues = ["daily", "weekdays", "weekly", "monthly"] as const;
export type Repeat = (typeof repeatValues)[number];

/** When a delegated task runs: once at `at`, or from `at` on a repeat, in the user's time zone. */
export const taskScheduleSchema = z.object({
  at: z.iso
    .datetime({ offset: true })
    .describe("First run, ISO 8601 with the user's UTC offset, e.g. 2026-12-11T09:00:00+05:30"),
  repeat: z
    .enum(repeatValues)
    .optional()
    .describe("Leave out for a one-off. weekdays = Monday to Friday."),
  timeZone: z
    .string()
    .max(64)
    .optional()
    .describe("The user's IANA time zone, e.g. Asia/Kolkata, so repeats keep their local time"),
});
export type TaskSchedule = z.infer<typeof taskScheduleSchema>;

/** The wall-clock parts of an instant in a time zone (falls back to UTC for unknown zones). */
function parts(ms: number, timeZone: string) {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  } catch {
    return parts(ms, "UTC");
  }
  const get = (type: string) =>
    Number(format.formatToParts(ms).find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** The instant a wall-clock time has in a time zone (the later reading in a DST gap). */
function zoned(
  local: { year: number; month: number; day: number; hour: number; minute: number; second: number },
  timeZone: string,
) {
  const asUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  let guess = asUtc;
  // Two passes settle the zone's offset at that moment, DST changes included.
  for (let i = 0; i < 2; i++) {
    const p = parts(guess, timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += asUtc - shown;
  }
  return guess;
}

/**
 * The next run of a repeating schedule strictly after `after` (ms), keeping the first run's local
 * time of day; null for a one-off. Missed runs are skipped, never caught up one by one.
 */
export function nextRunAfter(schedule: TaskSchedule, after: number): string | null {
  if (!schedule.repeat) return null;
  const timeZone = schedule.timeZone || "UTC";
  const first = Date.parse(schedule.at);
  const start = parts(first, timeZone);
  const day = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const at = (d: Date) =>
    zoned(
      {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
        hour: start.hour,
        minute: start.minute,
        second: start.second,
      },
      timeZone,
    );
  if (schedule.repeat === "monthly") {
    // The same day of the month, or the month's last day when it is shorter (31st -> 30th).
    for (let months = 1; months < 1200; months++) {
      const year = start.year + Math.floor((start.month - 1 + months) / 12);
      const month = (start.month - 1 + months) % 12;
      const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const candidate = at(new Date(Date.UTC(year, month, Math.min(start.day, last))));
      if (candidate > after) return new Date(candidate).toISOString();
    }
    return null;
  }
  const step = schedule.repeat === "weekly" ? 7 : 1;
  // Jump close to `after` first, so a long-missed daily task doesn't loop through every day.
  const behind = Math.max(0, Math.floor((after - first) / 86_400_000) - 2);
  day.setUTCDate(day.getUTCDate() + Math.floor(behind / step) * step);
  for (let i = 0; i < 400; i++) {
    day.setUTCDate(day.getUTCDate() + step);
    const weekday = day.getUTCDay();
    if (schedule.repeat === "weekdays" && (weekday === 0 || weekday === 6)) continue;
    const candidate = at(day);
    if (candidate > after) return new Date(candidate).toISOString();
  }
  return null;
}

/** "Every week", "Weekdays", ... for a repeat. */
export function repeatLabel(repeat: Repeat | undefined) {
  return repeat === "daily"
    ? "Every day"
    : repeat === "weekdays"
      ? "Weekdays"
      : repeat === "weekly"
        ? "Every week"
        : repeat === "monthly"
          ? "Every month"
          : "Once";
}

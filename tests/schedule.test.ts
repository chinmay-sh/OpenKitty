import assert from "node:assert/strict";
import { test } from "node:test";
import { nextRunAfter, taskScheduleSchema } from "../packages/domain/src/schedule.ts";

const ms = (iso: string) => Date.parse(iso);

test("a one-off schedule has no next run", () => {
  assert.equal(nextRunAfter({ at: "2026-12-11T09:00:00+05:30" }, ms("2026-12-11T04:00:00Z")), null);
});

test("daily and weekly repeats keep the local time and skip missed runs", () => {
  const daily = {
    at: "2026-12-07T09:00:00+05:30",
    repeat: "daily" as const,
    timeZone: "Asia/Kolkata",
  };
  assert.equal(nextRunAfter(daily, ms("2026-12-07T03:30:00Z")), "2026-12-08T03:30:00.000Z");
  // Server was off for a month: the next run is the next one due, not a backlog.
  assert.equal(nextRunAfter(daily, ms("2027-01-10T05:00:00Z")), "2027-01-11T03:30:00.000Z");
  const weekly = {
    at: "2026-12-07T09:00:00+05:30",
    repeat: "weekly" as const,
    timeZone: "Asia/Kolkata",
  };
  assert.equal(nextRunAfter(weekly, ms("2026-12-07T03:30:00Z")), "2026-12-14T03:30:00.000Z");
  assert.equal(nextRunAfter(weekly, ms("2027-03-01T00:00:00Z")), "2027-03-01T03:30:00.000Z");
});

test("weekday repeats skip Saturday and Sunday", () => {
  // Friday 2026-12-11, 08:00 New York time.
  const weekdays = {
    at: "2026-12-11T08:00:00-05:00",
    repeat: "weekdays" as const,
    timeZone: "America/New_York",
  };
  assert.equal(nextRunAfter(weekdays, ms("2026-12-11T13:00:00Z")), "2026-12-14T13:00:00.000Z");
});

test("repeats follow daylight saving time in their zone", () => {
  // 8:00 in New York is 13:00 UTC in winter and 12:00 UTC after 2027-03-14.
  const daily = {
    at: "2027-03-12T08:00:00-05:00",
    repeat: "daily" as const,
    timeZone: "America/New_York",
  };
  assert.equal(nextRunAfter(daily, ms("2027-03-13T13:00:00Z")), "2027-03-14T12:00:00.000Z");
});

test("monthly repeats clamp to short months", () => {
  const monthly = { at: "2027-01-31T10:00:00Z", repeat: "monthly" as const, timeZone: "UTC" };
  assert.equal(nextRunAfter(monthly, ms("2027-01-31T10:00:00Z")), "2027-02-28T10:00:00.000Z");
  assert.equal(nextRunAfter(monthly, ms("2027-02-28T10:00:00Z")), "2027-03-31T10:00:00.000Z");
});

test("schedules need an explicit UTC offset", () => {
  assert.equal(taskScheduleSchema.safeParse({ at: "2026-12-11T09:00:00" }).success, false);
  assert.equal(taskScheduleSchema.safeParse({ at: "2026-12-11T09:00:00Z" }).success, true);
  assert.equal(
    taskScheduleSchema.safeParse({ at: "2026-12-11T09:00:00Z", repeat: "hourly" }).success,
    false,
  );
});

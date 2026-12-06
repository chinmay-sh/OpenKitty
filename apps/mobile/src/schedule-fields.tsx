import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { type Repeat, repeatValues, type TaskSchedule } from "../../../packages/domain/src/agent";
import DateTimeEditor from "./DateTimeEditor";
import { isCompleteInstant } from "./date-time";

/** The phone's time zone, so repeats keep their local time across DST. */
export const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export type ScheduleDraft = { later: boolean; at: string; repeat?: Repeat };

/** Tomorrow at 9:00, a sensible first suggestion for "later". */
export function defaultScheduleDraft(): ScheduleDraft {
  const at = new Date();
  at.setDate(at.getDate() + 1);
  at.setHours(9, 0, 0, 0);
  return { later: false, at: at.toISOString() };
}

/** The schedule to send, undefined for "now", or an error to show. */
export function scheduleFromDraft(
  draft: ScheduleDraft,
  now = Date.now(),
): { schedule?: TaskSchedule; error?: string } {
  if (!draft.later) return {};
  if (!isCompleteInstant(draft.at)) return { error: "Choose a date and time." };
  if (Date.parse(draft.at) <= now) return { error: "Choose a time in the future." };
  return {
    schedule: {
      at: draft.at,
      ...(draft.repeat ? { repeat: draft.repeat } : {}),
      timeZone: deviceTimeZone,
    },
  };
}

/** "Now" or "Later" with a start time and a repeat, for delegating a task. */
export function ScheduleFields({
  value,
  onChange,
}: {
  value: ScheduleDraft;
  onChange: (next: ScheduleDraft) => void;
}) {
  return (
    <View className="gap-3">
      <Text className="text-sm font-medium text-foreground">When</Text>
      <Segmented
        options={[
          { id: "now", label: "Now" },
          { id: "later", label: "Later" },
        ]}
        selected={value.later ? "later" : "now"}
        onSelect={(id) => onChange({ ...value, later: id === "later" })}
      />
      {value.later && (
        <>
          <DateTimeEditor
            label="Start"
            value={value.at}
            timeZone={deviceTimeZone}
            allDay={false}
            onChange={(at) => onChange({ ...value, at })}
          />
          <Text className="text-sm font-medium text-foreground">Repeat</Text>
          <Segmented
            options={[
              { id: "once", label: "Once" },
              ...repeatValues.map((id) => ({ id, label: id })),
            ]}
            selected={value.repeat ?? "once"}
            onSelect={(id) =>
              onChange({ ...value, repeat: id === "once" ? undefined : (id as Repeat) })
            }
          />
        </>
      )}
    </View>
  );
}

function Segmented({
  options,
  selected,
  onSelect,
}: {
  options: { id: string; label: string }[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" className="flex-row rounded-xl bg-muted p-1">
      {options.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="radio"
          accessibilityState={{ checked: selected === item.id }}
          onPress={() => onSelect(item.id)}
          className={`flex-1 items-center rounded-lg py-2 ${selected === item.id ? "bg-card" : ""}`}
        >
          <Text
            numberOfLines={1}
            className={`text-sm capitalize ${selected === item.id ? "font-semibold text-foreground" : "text-muted-foreground"}`}
          >
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

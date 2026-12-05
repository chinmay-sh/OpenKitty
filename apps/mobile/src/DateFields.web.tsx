import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";

interface DateFieldsProps {
  label: string;
  date: string;
  time: string;
  allDay: boolean;
  onChange: (date: string, time: string) => void;
}
export default function DateFields({ label, date, time, allDay, onChange }: DateFieldsProps) {
  const c = usePalette();
  const style = {
    border: `1px solid ${c.border}`,
    borderRadius: 12,
    padding: "0 14px",
    height: 48,
    fontSize: 15,
    color: c.foreground,
    background: c.card,
    colorScheme: c.dark ? "dark" : "light",
    fontFamily: "inherit",
    width: "100%",
    boxSizing: "border-box" as const,
  };
  return (
    <View className="mb-4 flex-row gap-3">
      <View className="gap-1.5" style={{ flex: 1.2 }}>
        <Text className="text-sm font-medium text-foreground">{label} date</Text>
        <input
          aria-label={`${label} date`}
          type="date"
          value={date}
          onChange={(e) => onChange(e.target.value, time)}
          style={style}
        />
      </View>
      {!allDay && (
        <View className="flex-1 gap-1.5">
          <Text className="text-sm font-medium text-foreground">{label} time</Text>
          <input
            aria-label={`${label} time`}
            type="time"
            value={time}
            onChange={(e) => onChange(date, e.target.value)}
            style={style}
          />
        </View>
      )}
    </View>
  );
}

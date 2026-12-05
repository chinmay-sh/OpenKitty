import { Moon, Smartphone, Sun, SunMoon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Text } from "@/components/ui/text";
import { loadPreference, savePreference } from "@/src/session-store";
import { setThemeMode } from "@/src/theme/palette";
import {
  IconTile,
  RowHairline,
  type RowStagger,
  SegmentedControl,
  type SegmentOption,
  tints,
} from "./settings-list";

export type ThemeChoice = "system" | "light" | "dark";

const OPTIONS: readonly SegmentOption<ThemeChoice>[] = [
  { value: "system", label: "System", icon: Smartphone },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/**
 * The Appearance row: a three-way System / Light / Dark control inline in the Preferences card.
 * The choice applies at once and is saved on this device.
 */
export function AppearanceRow({ index = 0, delay = 0, last }: RowStagger) {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => {
    let active = true;
    void loadPreference("theme").then((value) => {
      if (active && (value === "system" || value === "light" || value === "dark")) {
        setChoice(value);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  async function choose(next: ThemeChoice) {
    const previous = choice;
    setChoice(next);
    setThemeMode(next);
    try {
      await savePreference("theme", next);
    } catch {
      // Keep the control honest about what is actually stored on the device.
      setChoice(previous);
      setThemeMode(previous);
    }
  }
  return (
    <Animated.View entering={FadeInDown.delay(delay + 80 + index * 55).duration(400)}>
      <View className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5">
        <IconTile icon={SunMoon} tint={tints.indigo} />
        <Text className="flex-1 text-[16px] font-medium text-foreground">Appearance</Text>
      </View>
      <View className="px-3.5 pb-3.5">
        <SegmentedControl
          options={OPTIONS}
          value={choice}
          onChange={(next) => void choose(next)}
          label="Appearance"
        />
      </View>
      {!last && <RowHairline />}
    </Animated.View>
  );
}

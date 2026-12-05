import { Stack } from "expo-router";
import { usePalette } from "@/src/theme/palette";

/** Screens pushed from the Plans tab: goals, tracked pages, and the forms that create them. */
export default function PlansLayout() {
  const c = usePalette();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.foreground,
        headerTitleStyle: { fontWeight: "600" },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: c.background },
      }}
    >
      <Stack.Screen name="goal/[id]" options={{ title: "Goal" }} />
      <Stack.Screen name="monitor/[id]" options={{ title: "Tracking" }} />
      <Stack.Screen name="new-goal" options={{ title: "Create a goal" }} />
      <Stack.Screen name="track" options={{ title: "Track a page" }} />
    </Stack>
  );
}

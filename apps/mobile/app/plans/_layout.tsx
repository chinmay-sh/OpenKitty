import { Stack } from "expo-router";
import { useStackOptions } from "@/components/app/stack-options";

/** Screens pushed from the Plans tab: goals, tracked pages, and the forms that create them. */
export default function PlansLayout() {
  const stackOptions = useStackOptions();
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="goal/[id]" options={{ title: "Goal" }} />
      <Stack.Screen name="monitor/[id]" options={{ title: "Tracking" }} />
      <Stack.Screen name="new-goal" options={{ title: "Create a goal" }} />
      <Stack.Screen name="track" options={{ title: "Track a page" }} />
    </Stack>
  );
}

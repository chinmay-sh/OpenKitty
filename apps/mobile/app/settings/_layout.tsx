import { Stack } from "expo-router";
import { useStackOptions } from "@/components/app/stack-options";

/** The pushed settings screens: one native header each, with the app's tokens and no shadow. */
export default function SettingsLayout() {
  const stackOptions = useStackOptions();
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="personality" options={{ title: "Personality & memory" }} />
      <Stack.Screen name="google" options={{ title: "Google" }} />
      <Stack.Screen name="mcp" options={{ title: "Custom tools (MCP)" }} />
      <Stack.Screen name="skills" options={{ title: "Skills" }} />
      <Stack.Screen name="vault" options={{ title: "Secret vault" }} />
      <Stack.Screen name="permissions" options={{ title: "Saved permissions" }} />
      <Stack.Screen name="devices" options={{ title: "Signed-in devices" }} />
      <Stack.Screen name="voice" options={{ title: "Voice" }} />
    </Stack>
  );
}

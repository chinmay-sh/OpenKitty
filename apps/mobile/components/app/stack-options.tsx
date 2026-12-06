import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { Platform, Pressable } from "react-native";
import { usePalette } from "@/src/theme/palette";

/**
 * On the web a page opened by its address (a reload, a bookmark) has no history, so the stack
 * shows no back button. This one goes back when it can and home otherwise.
 */
function WebBack({ color }: { color: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      className="mr-2 rounded-full p-2 active:opacity-60"
    >
      <ArrowLeft size={22} color={color} />
    </Pressable>
  );
}

/** Header options shared by the app's stacks: theme colours, no shadow, and the web back button. */
export function useStackOptions() {
  const c = usePalette();
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: c.background },
    headerTintColor: c.foreground,
    headerTitleStyle: { fontWeight: "600" as const },
    headerBackButtonDisplayMode: "minimal" as const,
    contentStyle: { backgroundColor: c.background },
    ...(Platform.OS === "web" ? { headerLeft: () => <WebBack color={c.foreground} /> } : {}),
  };
}

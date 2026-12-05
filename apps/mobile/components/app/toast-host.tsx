import { Check, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";

/** The workspace's one-line notices (`notify()`), floating above the tab bar. */
export function ToastHost({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const c = usePalette();
  if (!message) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 84 }}
      className="items-center"
    >
      <Animated.View
        entering={FadeInDown.duration(220)}
        exiting={FadeOutDown.duration(180)}
        accessibilityRole="alert"
        className="max-w-[560px] flex-row items-center gap-3 rounded-2xl bg-foreground px-4 py-3"
      >
        <Check size={16} color={c.primary} />
        <Text className="shrink text-sm text-background">{message}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          hitSlop={10}
          onPress={onDismiss}
        >
          <X size={16} color={c.background} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

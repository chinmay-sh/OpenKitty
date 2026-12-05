import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Text } from "@/components/ui/text";
import { Mascot } from "@/src/ui";

/** The chat before its first message: the kitty, a hello, and a few things to try. */
export function EmptyChat({
  name,
  avatar,
  suggestions,
}: {
  name: string;
  avatar?: ComponentProps<typeof Mascot>["variant"];
  suggestions: { text: string; onPress: () => void }[];
}) {
  return (
    <View className="flex-1 items-center justify-center gap-4 px-2 py-10">
      <Animated.View entering={FadeInDown.duration(420)} className="items-center gap-4">
        <View className="h-24 w-24 items-center justify-center rounded-full bg-warm">
          <Mascot size={68} variant={avatar} />
        </View>
        <Text className="text-center text-2xl font-semibold tracking-tight text-foreground">
          Hi, I&apos;m {name}
        </Text>
        <Text className="max-w-[320px] text-center text-base leading-6 text-muted-foreground">
          Tell me what&apos;s on your mind. I can make a plan, work with your apps, and use my
          computer to help.
        </Text>
      </Animated.View>
      <View className="mt-2 w-full max-w-[380px] gap-2">
        {suggestions.map((item, index) => (
          <Animated.View
            key={item.text}
            entering={FadeInDown.delay(120 + index * 60).duration(380)}
          >
            <Pressable
              accessibilityRole="button"
              onPress={item.onPress}
              className="rounded-2xl border border-border bg-card px-4 py-3.5 active:bg-muted"
            >
              <Text className="text-[15px] text-foreground">{item.text}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

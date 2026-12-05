import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

function Dot({ delay }: { delay: number }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withDelay(
      delay,
      withRepeat(
        withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })),
        -1,
      ),
    );
  }, [delay, lift]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.35 + lift.value * 0.65,
    transform: [{ translateY: -3 * lift.value }],
  }));
  return <Animated.View style={style} className="h-2 w-2 rounded-full bg-muted-foreground" />;
}

/** Three dots that bob in turn while the agent works. */
export function TypingDots() {
  return (
    <View
      accessibilityLabel="Agent is working"
      className="flex-row items-center gap-1.5 self-start rounded-full bg-muted px-4 py-3.5"
    >
      {[0, 140, 280].map((delay) => (
        <Dot key={delay} delay={delay} />
      ))}
    </View>
  );
}

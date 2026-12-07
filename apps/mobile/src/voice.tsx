import { Hand, type LucideIcon, Mic, MicOff, PhoneOff } from "lucide-react-native";
import { useEffect } from "react";
import { ActivityIndicator, Modal, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { useVoiceLoop } from "./features/voice/use-voice-loop";
import { Mascot } from "./ui";

function RoundIconButton({
  label,
  icon: Icon,
  onPress,
  tone,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  tone: "primary" | "muted" | "danger";
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={`h-14 w-14 items-center justify-center rounded-full active:opacity-70 ${
        tone === "danger" ? "bg-destructive" : tone === "primary" ? "bg-primary" : "bg-muted"
      }`}
    >
      <Icon
        size={23}
        strokeWidth={1.8}
        color={
          tone === "danger" ? "#FFFFFF" : tone === "primary" ? c.primaryForeground : c.foreground
        }
      />
    </Pressable>
  );
}

/** Hands-free voice call: listen → transcribe → agent → speak, then listen again. */
export function VoiceMode({
  onClose,
  onUtterance,
  lastReply,
  replying,
}: {
  onClose: () => void;
  onUtterance: (text: string) => void;
  lastReply?: string | null;
  replying: boolean;
}) {
  const insets = useSafeAreaInsets();
  const {
    phase,
    label,
    level,
    transcript,
    reply,
    hint,
    error,
    muted,
    toggleMute,
    interrupt,
    end,
    retry,
  } = useVoiceLoop({ onClose, onUtterance, lastReply, replying });

  const c = usePalette();
  const ringColor =
    phase === "error" ? c.destructive : phase === "muted" ? c.mutedForeground : c.primary;
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withSpring(
      1 + (phase === "listening" || phase === "speaking" ? level * 0.3 : 0),
      {
        damping: 14,
        stiffness: 160,
      },
    );
  }, [level, phase, scale]);
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const busy = phase === "thinking" || phase === "transcribing";
  return (
    <Modal transparent animationType="slide" visible onRequestClose={end}>
      <View
        accessibilityViewIsModal
        className="flex-1 bg-background px-6"
        style={{
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: Math.max(insets.bottom, 20),
        }}
      >
        <Text className="self-center text-xs text-muted-foreground">Voice mode</Text>
        <View className="flex-1 items-center justify-center gap-6">
          <Animated.View
            className="h-64 w-64 items-center justify-center rounded-full border-2 bg-accent"
            style={[{ borderColor: ringColor }, ringStyle]}
          >
            <Mascot size={160} variant="sky" />
          </Animated.View>
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="text"
            className="text-[13px] font-bold uppercase tracking-[1.8px] text-foreground"
          >
            {label}
          </Text>
          <View className="min-h-24 max-w-[460px] items-center gap-2.5">
            {busy && <ActivityIndicator color={c.primary} />}
            {!!transcript && phase !== "speaking" && (
              <Text numberOfLines={3} className="text-center text-base text-foreground">
                You: “{transcript}”
              </Text>
            )}
            {!!reply && phase === "speaking" && (
              <Text
                numberOfLines={6}
                className="text-center text-[17px] leading-[26px] text-foreground"
              >
                {reply}
              </Text>
            )}
            {!!hint && (
              <Text
                accessibilityLiveRegion="polite"
                className={`text-center text-sm ${
                  phase === "error" ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {hint}
              </Text>
            )}
            {phase === "error" && error && (
              <Pressable
                accessibilityRole="button"
                onPress={retry}
                className="min-h-12 items-center justify-center rounded-xl bg-muted px-5 active:opacity-80"
              >
                <Text className="text-sm font-semibold text-foreground">Try again</Text>
              </Pressable>
            )}
          </View>
        </View>
        <View className="flex-row items-center justify-center gap-4">
          <RoundIconButton
            label={muted ? "Unmute the microphone" : "Mute the microphone"}
            icon={muted ? MicOff : Mic}
            tone={muted ? "muted" : "primary"}
            onPress={toggleMute}
          />
          {phase === "speaking" && (
            <RoundIconButton label="Interrupt" icon={Hand} tone="muted" onPress={interrupt} />
          )}
          <RoundIconButton label="End voice mode" icon={PhoneOff} onPress={end} tone="danger" />
        </View>
      </View>
    </Modal>
  );
}

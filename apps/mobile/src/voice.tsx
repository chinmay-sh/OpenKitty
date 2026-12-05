import { Hand, type LucideIcon, Mic, MicOff, PhoneOff } from "lucide-react-native";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Phase, useVoiceLoop } from "./features/voice/use-voice-loop";
import { Button, colors, Mascot, s } from "./ui";

const RING: Record<Phase, { color: string; tint: string }> = {
  listening: { color: "#2E9E5B", tint: "rgba(46, 158, 91, 0.14)" },
  transcribing: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  thinking: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  speaking: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  muted: { color: colors.muted, tint: "rgba(105, 113, 118, 0.1)" },
  error: { color: colors.danger, tint: "rgba(170, 74, 69, 0.12)" },
};

function RoundIconButton({
  label,
  icon: Icon,
  onPress,
  danger,
  filled,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  danger?: boolean;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: danger ? "#E5484D" : filled ? colors.text : colors.card,
        shadowColor: "#18384B",
        shadowOpacity: 0.08,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <Icon size={23} strokeWidth={1.8} color={danger || filled ? "#FFF" : colors.text} />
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

  const ring = RING[phase];
  const ringScale = 1 + (phase === "listening" || phase === "speaking" ? level * 0.3 : 0);
  const busy = phase === "thinking" || phase === "transcribing";
  return (
    <Modal transparent animationType="slide" visible onRequestClose={end}>
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingHorizontal: 24,
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: Math.max(insets.bottom, 20),
        }}
      >
        <Text style={[s.small, { alignSelf: "center" }]}>Voice mode</Text>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 24 }}>
          <View
            style={{
              width: 250,
              height: 250,
              borderRadius: 125,
              borderWidth: 2,
              borderColor: ring.color,
              backgroundColor: ring.tint,
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: ringScale }],
            }}
          >
            <Mascot size={160} variant="sky" />
          </View>
          <View accessible={false} style={[s.row, { gap: 5, alignItems: "flex-end", height: 23 }]}>
            {[0.6, 1, 0.75].map((factor) => (
              <View
                key={factor}
                style={{
                  width: 4,
                  height: 5 + Math.round(level * 18 * factor),
                  borderRadius: 2,
                  backgroundColor: ring.color,
                }}
              />
            ))}
          </View>
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="text"
            style={{
              fontSize: 13,
              fontWeight: "700",
              letterSpacing: 1.8,
              textTransform: "uppercase",
              color: colors.text,
            }}
          >
            {label}
          </Text>
          <View style={{ minHeight: 96, maxWidth: 460, alignItems: "center", gap: 10 }}>
            {busy && <ActivityIndicator color={colors.blueDark} />}
            {!!transcript && phase !== "speaking" && (
              <Text numberOfLines={3} style={[s.text, { textAlign: "center" }]}>
                You: “{transcript}”
              </Text>
            )}
            {!!reply && phase === "speaking" && (
              <Text
                numberOfLines={6}
                style={{ fontSize: 17, lineHeight: 26, color: colors.text, textAlign: "center" }}
              >
                {reply}
              </Text>
            )}
            {!!hint && (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  s.small,
                  { textAlign: "center" },
                  phase === "error" && { color: colors.danger },
                ]}
              >
                {hint}
              </Text>
            )}
            {phase === "error" && error && <Button onPress={retry}>Try again</Button>}
          </View>
        </View>
        <View style={[s.row, { justifyContent: "center", gap: 16 }]}>
          <RoundIconButton
            label={muted ? "Unmute the microphone" : "Mute the microphone"}
            icon={muted ? MicOff : Mic}
            filled={!muted}
            onPress={toggleMute}
          />
          {phase === "speaking" && (
            <Button
              icon={Hand}
              onPress={interrupt}
              style={{ height: 58, borderRadius: 29, paddingHorizontal: 24 }}
            >
              Interrupt
            </Button>
          )}
          <RoundIconButton label="End voice mode" icon={PhoneOff} onPress={end} danger />
        </View>
      </View>
    </Modal>
  );
}

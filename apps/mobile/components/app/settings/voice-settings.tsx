import { Mic } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { Text } from "@/components/ui/text";
import {
  type DictationEngine,
  ENGINE_LABELS,
  type EngineAvailability,
  engineAvailable,
  parseEngine,
  resolveEngine,
} from "@/src/dictation-engine";
import { loadEngineAvailability } from "@/src/gemini-live";
import { loadPreference, savePreference } from "@/src/session-store";
import { useWorkspace } from "@/src/workspace";
import {
  RowHairline,
  type RowStagger,
  rowEntering,
  Section,
  SwitchRow,
  tints,
} from "./settings-list";

const ENGINE_HELP: Record<DictationEngine, string> = {
  auto: "Gemini Live when your server has a Gemini Live key; otherwise your phone types live and the server re-transcribes when you stop; otherwise whichever is available.",
  "gemini-live":
    "Words stream in from Gemini Live through your server (needs GEMINI_LIVE_API_KEY).",
  "phone-gemini":
    "Your phone types live, then your server's speech-to-text replaces it with a more accurate transcript when you stop.",
  phone: "Only your phone's speech recognition; nothing is sent to the server.",
  server: "Your server transcribes when you stop (STT_MODEL); no live words.",
};

/**
 * Voice preferences, moved out of the "Settings & security" sheet: the voice-button switch and the
 * dictation engine picker, with the same preference keys (`voiceInput`, `dictationEngine`).
 */
export function VoiceSettings() {
  const [dictation, setDictation] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void loadPreference("voiceInput").then((value) => {
      if (active) setDictation(value === "dictation");
    });
    return () => {
      active = false;
    };
  }, []);
  async function change(next: boolean) {
    const previous = dictation;
    setDictation(next);
    setError("");
    try {
      await savePreference("voiceInput", next ? "dictation" : "conversation");
    } catch (e) {
      // Keep the switch honest about what is actually stored on the device.
      setDictation(previous);
      setError(
        `Voice button setting could not be saved: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  return (
    <View className="gap-6">
      <Section
        title="Voice button"
        delay={40}
        footer="On: the mic types what you say into the message box. Off: it opens a live voice conversation."
      >
        <SwitchRow
          icon={Mic}
          tint={tints.teal}
          label="Voice button types instead of talking"
          value={dictation}
          onChange={(next) => void change(next)}
        />
      </Section>
      {!!error && (
        <Text accessibilityRole="alert" className="px-1 text-sm leading-5 text-destructive">
          {error}
        </Text>
      )}
      {dictation && <DictationEngineSection delay={110} />}
    </View>
  );
}

/** Chooses the voice typing engine; unavailable choices are marked and fall back when used. */
function DictationEngineSection({ delay }: { delay: number }) {
  const { api } = useWorkspace();
  const [engine, setEngine] = useState<DictationEngine>("auto");
  const [availability, setAvailability] = useState<EngineAvailability | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void loadPreference("dictationEngine").then((value) => {
      if (active) setEngine(parseEngine(value));
    });
    void loadEngineAvailability(api).then((value) => {
      if (active) setAvailability(value);
    });
    return () => {
      active = false;
    };
  }, [api]);
  async function change(next: DictationEngine) {
    const previous = engine;
    setEngine(next);
    setError("");
    try {
      await savePreference("dictationEngine", next);
    } catch (e) {
      // Keep the picker honest about what is actually stored on the device.
      setEngine(previous);
      setError(
        `Voice typing setting could not be saved: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  const unavailable = (item: DictationEngine) =>
    item !== "auto" && !!availability && !engineAvailable(item, availability);
  const resolved =
    availability && engine === "auto" ? resolveEngine("auto", availability).engine : null;
  const help = `${ENGINE_HELP[engine]}${
    resolved ? ` Right now: ${ENGINE_LABELS[resolved]}.` : ""
  }${unavailable(engine) ? " Not available right now, so another engine is used." : ""}`;
  return (
    <View className="gap-2">
      <Section title="Voice typing engine" delay={delay} footer={help}>
        <EngineChipsRow>
          {(Object.keys(ENGINE_LABELS) as DictationEngine[]).map((item) => (
            <EngineChip
              key={item}
              label={
                unavailable(item) ? `${ENGINE_LABELS[item]} (unavailable)` : ENGINE_LABELS[item]
              }
              checked={engine === item}
              onPress={() => void change(item)}
            />
          ))}
        </EngineChipsRow>
      </Section>
      {!!error && (
        <Text
          accessibilityRole="alert"
          className="mx-4 text-[13px] leading-[18px] text-destructive"
        >
          {error}
        </Text>
      )}
    </View>
  );
}

function EngineChipsRow({ children, ...stagger }: RowStagger & { children: ReactNode }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="flex-row flex-wrap gap-2 p-3.5">{children}</View>
      {!stagger.last && <RowHairline inset={14} />}
    </Animated.View>
  );
}

function EngineChip({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      onPress={onPress}
      className={`min-h-[44px] justify-center rounded-full border px-4 py-2 active:opacity-70 ${
        checked ? "border-primary bg-primary" : "border-border bg-card"
      }`}
    >
      <Text
        className={`text-[13px] font-semibold ${checked ? "text-primary-foreground" : "text-foreground"}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

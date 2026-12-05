import { MessageSquare } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { usePalette } from "@/src/theme/palette";
import { Mascot } from "@/src/ui";
import type { AgentIdentity, AgentMemory } from "../../../../../packages/domain/src/agent";
import {
  RowHairline,
  type RowStagger,
  rowEntering,
  Section,
  SegmentedControl,
  type SegmentOption,
  SwitchRow,
  tints,
} from "./settings-list";

type Avatar = NonNullable<AgentIdentity["avatar"]>;
type Tone = AgentIdentity["tone"];

const AVATARS: { value: Avatar; label: string }[] = [
  { value: "sky", label: "Sky" },
  { value: "sand", label: "Sand" },
  { value: "lilac", label: "Lilac" },
];

const TONES: readonly SegmentOption<Tone>[] = [
  { value: "warm", label: "Warm" },
  { value: "concise", label: "Concise" },
  { value: "thoughtful", label: "Thoughtful" },
];

function stamp(value?: string) {
  return value
    ? new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Not checked yet";
}

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/**
 * The agent's identity and memory, moved out of the old AppsScreen and restyled. The API calls are
 * unchanged: `mutate("/identity", …)` saves the personality, `mutate("/memories", …)` adds a
 * memory, and each memory is corrected or forgotten through its own row.
 */
export function PersonalityEditor() {
  const { data, mutate } = useAgentWorkspace();
  const c = usePalette();
  const [name, setName] = useState(data?.identity.name || "OpenKitty");
  const [tone, setTone] = useState<Tone>(data?.identity.tone || "warm");
  const [avatar, setAvatar] = useState<Avatar>(data?.identity.avatar || "sky");
  const [showChatUpdates, setShowChatUpdates] = useState(data?.identity.showChatUpdates !== false);
  const [memory, setMemory] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data?.identity) {
      setName(data.identity.name);
      setTone(data.identity.tone);
      setAvatar(data.identity.avatar || "sky");
      setShowChatUpdates(data.identity.showChatUpdates !== false);
    }
  }, [
    data?.identity.name,
    data?.identity.tone,
    data?.identity.avatar,
    data?.identity.showChatUpdates,
  ]);
  async function save(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await mutate(path, body);
      if (path === "/memories") setMemory("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-6">
      <Section title="Your agent" delay={40}>
        <AvatarRow value={avatar} onSelect={setAvatar} />
        <FieldRow label="Name">
          <Input className="h-12 rounded-xl">
            <InputField
              value={name}
              onChangeText={setName}
              placeholder="OpenKitty"
              returnKeyType="done"
            />
          </Input>
        </FieldRow>
        <FieldRow label="Tone">
          <SegmentedControl options={TONES} value={tone} onChange={setTone} label="Tone" />
        </FieldRow>
        <SwitchRow
          icon={MessageSquare}
          tint={tints.teal}
          label="Show background updates in chat"
          value={showChatUpdates}
          onChange={() => setShowChatUpdates(!showChatUpdates)}
        />
        <NoteRow>
          Activity and notifications always keep the full record, including requests for approval.
        </NoteRow>
      </Section>
      <Animated.View entering={FadeInDown.delay(260).duration(420)}>
        <Button
          size="lg"
          className="h-12 rounded-xl"
          isDisabled={busy || !name.trim()}
          onPress={() =>
            void save("/identity", { name: name.trim(), tone, avatar, showChatUpdates })
          }
        >
          {busy && <ButtonSpinner color={c.primaryForeground} />}
          <ButtonText className="text-base font-semibold">Save preferences</ButtonText>
        </Button>
      </Animated.View>
      <Section title="Memory" delay={140} footer="Context you can inspect, correct or forget.">
        {data?.memories.map((item) => (
          <MemoryRow key={item.id} memory={item} />
        ))}
        <FieldRow label="Remember something about me">
          <Input className="h-12 rounded-xl">
            <InputField
              value={memory}
              onChangeText={setMemory}
              placeholder="I prefer morning meetings"
            />
          </Input>
          <Button
            size="lg"
            className="mt-2.5 h-12 rounded-xl"
            isDisabled={busy || !memory.trim()}
            onPress={() =>
              void save("/memories", { text: memory.trim(), source: "User added in Apps" })
            }
          >
            {busy && <ButtonSpinner color={c.primaryForeground} />}
            <ButtonText className="text-base font-semibold">Remember</ButtonText>
          </Button>
        </FieldRow>
      </Section>
      {!!error && (
        <Text accessibilityRole="alert" className="px-1 text-sm leading-5 text-destructive">
          {error}
        </Text>
      )}
    </View>
  );
}

function AvatarRow({
  value,
  onSelect,
  ...stagger
}: RowStagger & { value: Avatar; onSelect: (next: Avatar) => void }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="flex-row items-center justify-center gap-4 py-4">
        {AVATARS.map((item) => (
          <Pressable
            key={item.value}
            accessibilityRole="radio"
            accessibilityLabel={`${item.label} avatar`}
            accessibilityState={{ checked: value === item.value }}
            onPress={() => onSelect(item.value)}
            className={`items-center rounded-[26px] border p-1.5 ${
              value === item.value ? "border-ring bg-accent" : "border-transparent"
            }`}
          >
            <Mascot size={62} variant={item.value} />
          </Pressable>
        ))}
      </View>
      {!stagger.last && <RowHairline inset={14} />}
    </Animated.View>
  );
}

/** A labelled block inside a card (a field, a control) that keeps the row rhythm and hairlines. */
function FieldRow({
  label,
  children,
  ...stagger
}: RowStagger & { label: string; children: ReactNode }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="gap-2.5 px-3.5 py-3.5">
        <Text className="text-[13px] font-medium text-muted-foreground">{label}</Text>
        {children}
      </View>
      {!stagger.last && <RowHairline inset={14} />}
    </Animated.View>
  );
}

/** The last, quiet block of a card: a small explanatory note. */
function NoteRow({ children, ...stagger }: RowStagger & { children: ReactNode }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="px-3.5 py-3.5">
        <Text className="text-[13px] leading-[18px] text-muted-foreground">{children}</Text>
      </View>
    </Animated.View>
  );
}

function MemoryRow({ memory, ...stagger }: RowStagger & { memory: AgentMemory }) {
  const { mutate } = useAgentWorkspace();
  const c = usePalette();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memory.text);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(forget: boolean) {
    setBusy(true);
    setError("");
    try {
      await mutate(`/memories/${memory.id}${forget ? "/forget" : ""}`, forget ? {} : { text });
      setEditing(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="gap-2.5 px-3.5 py-3.5">
        {editing ? (
          <Input className="h-12 rounded-xl">
            <InputField value={text} onChangeText={setText} placeholder="What should I remember?" />
          </Input>
        ) : (
          <Text className="text-[15px] leading-6 text-foreground">{memory.text}</Text>
        )}
        <Text className="text-[13px] text-muted-foreground">
          {memory.source} · {stamp(memory.createdAt)}
        </Text>
        <View className="flex-row gap-2">
          {editing ? (
            <Button
              variant="outline"
              className="h-11 rounded-xl px-4"
              isDisabled={busy || !text.trim()}
              onPress={() => void act(false)}
            >
              {busy && <ButtonSpinner color={c.foreground} />}
              <ButtonText>Save correction</ButtonText>
            </Button>
          ) : (
            <Button
              variant="outline"
              className="h-11 rounded-xl px-4"
              isDisabled={busy}
              onPress={() => setEditing(true)}
            >
              <ButtonText>Edit</ButtonText>
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 rounded-xl border-destructive px-4"
            isDisabled={busy}
            onPress={() => void act(true)}
          >
            <ButtonText className="text-destructive">Forget</ButtonText>
          </Button>
        </View>
        {!!error && (
          <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-destructive">
            {error}
          </Text>
        )}
      </View>
      {!stagger.last && <RowHairline inset={14} />}
    </Animated.View>
  );
}

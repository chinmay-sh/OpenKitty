import { ArrowUp, FileText, Mic, Plus, Square, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  TextInput,
  type TextStyle,
  View,
} from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";

// The card shows focus with its border, so the browser's own ring inside it is noise. Chrome draws
// `outline-style: auto` at any width, so only `none` removes it; React Native's types omit that
// value, but react-native-web passes it through.
const noFocusRing =
  Platform.OS === "web" ? ({ outlineStyle: "none" } as unknown as TextStyle) : undefined;

export interface ComposerProps {
  draft: string;
  onChangeDraft: (text: string) => void;
  placeholder: string;
  onSend: () => void;
  onStop: () => void;
  replying: boolean;
  canSend: boolean;
  /** The mic is shown when there is nothing to send, or always while dictating. */
  showMic: boolean;
  micLabel: string;
  dictating: boolean;
  transcribing: boolean;
  onMic: () => void;
  picking: boolean;
  onTogglePicker: () => void;
  attachments: { id: string; name: string }[];
  onRemoveAttachment: (id: string) => void;
}

/** The message box: grows with the text, attachments above it, attach / voice / send below. */
export function Composer(p: ComposerProps) {
  const c = usePalette();
  const [focused, setFocused] = useState(false);
  const [height, setHeight] = useState(24);
  const hasText = !!p.draft.trim();
  return (
    <View
      className={`rounded-3xl border bg-card px-3 pb-2 pt-3 ${focused ? "border-primary/40" : "border-border"}`}
      style={{
        shadowColor: "#000",
        shadowOpacity: c.dark ? 0 : focused ? 0.08 : 0.05,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 4 },
        elevation: focused ? 4 : 2,
      }}
    >
      {p.attachments.length > 0 && (
        <View className="mb-2 flex-row flex-wrap gap-1.5 px-1">
          {p.attachments.map((f) => (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              accessibilityLabel={`Remove attachment: ${f.name}`}
              onPress={() => p.onRemoveAttachment(f.id)}
              className="max-w-full flex-row items-center gap-1.5 rounded-full bg-accent px-3 py-1.5"
            >
              <FileText size={13} color={c.primary} />
              <Text numberOfLines={1} className="shrink text-xs text-foreground">
                {f.name}
              </Text>
              <X size={12} color={c.mutedForeground} />
            </Pressable>
          ))}
        </View>
      )}
      <TextInput
        accessibilityLabel="Message OpenKitty"
        value={p.draft}
        onChangeText={p.onChangeDraft}
        onContentSizeChange={(e) =>
          setHeight(Math.max(24, Math.min(144, e.nativeEvent.contentSize.height)))
        }
        placeholder={p.placeholder}
        placeholderTextColor={c.mutedForeground}
        selectionColor={c.primary}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        multiline
        style={{
          height: Math.max(24, height),
          maxHeight: 144,
          color: c.foreground,
          fontSize: 16,
          lineHeight: 22,
          paddingHorizontal: 6,
          paddingVertical: 0,
          textAlignVertical: "top",
          ...noFocusRing,
        }}
        onKeyPress={
          Platform.OS === "web"
            ? (event) => {
                if (
                  event.nativeEvent.key === "Enter" &&
                  !("shiftKey" in event.nativeEvent && event.nativeEvent.shiftKey)
                ) {
                  event.preventDefault();
                  p.onSend();
                }
              }
            : undefined
        }
      />
      <View className="mt-2 flex-row items-center gap-1">
        <IconButton
          label="Attach a document"
          expanded={p.picking}
          onPress={p.onTogglePicker}
          active={p.picking}
        >
          <Plus size={22} color={c.foreground} strokeWidth={1.8} />
        </IconButton>
        <View className="flex-1" />
        {p.showMic && !p.replying && (
          <IconButton label={p.micLabel} onPress={p.onMic} danger={p.dictating}>
            {p.transcribing ? (
              <ActivityIndicator color={c.primary} />
            ) : (
              <Mic size={21} strokeWidth={1.8} color={p.dictating ? "#FFFFFF" : c.foreground} />
            )}
          </IconButton>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={p.replying ? "Stop reply" : "Send message"}
          disabled={!p.replying && !p.canSend}
          onPress={p.replying ? p.onStop : p.onSend}
          className={`h-10 w-10 items-center justify-center rounded-full active:opacity-70 ${
            p.replying || hasText ? "bg-primary" : "bg-muted"
          }`}
        >
          {p.replying ? (
            <Square size={14} fill={c.primaryForeground} color={c.primaryForeground} />
          ) : (
            <ArrowUp
              size={20}
              strokeWidth={2.2}
              color={hasText ? c.primaryForeground : c.mutedForeground}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

function IconButton({
  label,
  onPress,
  children,
  active,
  danger,
  expanded,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  active?: boolean;
  danger?: boolean;
  expanded?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      hitSlop={4}
      className={`h-10 w-10 items-center justify-center rounded-full ${
        danger ? "bg-destructive" : active ? "bg-muted" : "active:bg-muted"
      }`}
    >
      {children}
    </Pressable>
  );
}

import { Stack } from "expo-router";
import { ArrowUpRight, Check, ChevronRight, type LucideIcon, X } from "lucide-react-native";
import { createContext, type ReactNode, useContext } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text as UIText } from "@/components/ui/text";
import { usePalette } from "./theme/palette";
export const colors = {
  canvas: "#FCFCFC",
  card: "#FFFFFF",
  text: "#11191C",
  muted: "#697176",
  line: "#EEEEF0",
  blue: "#C8E7FF",
  blueDark: "#1473C8",
  sky: "#EDF7FD",
  green: "#E3F3E8",
  lavender: "#F0EEFA",
  orange: "#FDF0DF",
  danger: "#AA4A45",
};
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  text: { color: colors.text, fontSize: 15, lineHeight: 23 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  small: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  label: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  title: { color: colors.text, fontSize: 23, fontWeight: "600", letterSpacing: -0.7 },
  heading: { color: colors.text, fontSize: 16, fontWeight: "600", letterSpacing: -0.25 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 23,
    borderWidth: 0,
    borderColor: colors.line,
    padding: 20,
  },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 18 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 19,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 16,
    backgroundColor: "#FFF",
    minHeight: 45,
  },
  field: { gap: 7, marginBottom: 16 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 17,
    minHeight: 42,
    paddingVertical: 10,
    borderRadius: 24,
  },
  primary: { backgroundColor: colors.blue },
  secondary: { backgroundColor: "#F1F2F3" },
  buttonText: { fontSize: 14, fontWeight: "600" },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: "flex-start",
    backgroundColor: colors.canvas,
  },
  chipText: { fontSize: 10, fontWeight: "600", color: colors.muted },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.sky,
  },
  error: { padding: 16, borderRadius: 14, backgroundColor: "#FBEFED", marginVertical: 10, gap: 4 },
  modalShade: {
    flex: 1,
    backgroundColor: "rgba(35,48,44,0.25)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  sheet: {
    backgroundColor: colors.canvas,
    borderRadius: 26,
    width: "100%",
    maxWidth: 790,
    maxHeight: "94%",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.line,
  },
});
export function Button({
  children,
  onPress,
  icon: Icon,
  primary,
  disabled,
  busy,
  small,
  danger,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  icon?: LucideIcon;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  danger?: boolean;
  style?: ViewStyle;
}) {
  const c = usePalette();
  const color = primary ? c.primaryForeground : danger ? c.destructive : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      onPress={onPress}
      style={style}
      className={`flex-row items-center justify-center gap-2 rounded-xl active:opacity-80 ${
        small ? "min-h-10 px-3.5 py-2" : "min-h-11 px-4 py-2.5"
      } ${primary ? "bg-primary" : danger ? "bg-destructive/10" : "bg-muted"} ${
        disabled || busy ? "opacity-50" : ""
      }`}
    >
      {busy ? (
        <ActivityIndicator color={color} size="small" />
      ) : Icon ? (
        <Icon size={15} color={color} />
      ) : null}
      <UIText className="text-sm font-semibold" style={{ color }}>
        {children}
      </UIText>
    </Pressable>
  );
}
export function IconButton({
  icon: Icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full bg-card active:bg-muted"
    >
      <Icon size={20} strokeWidth={1.8} color={c.foreground} />
    </Pressable>
  );
}
export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={style} className="gap-3 rounded-2xl border border-border bg-card p-4">
      {children}
    </View>
  );
}
export function Chip({ children, tint }: { children: ReactNode; tint?: string }) {
  return (
    <View
      className={`self-start rounded-full px-2.5 py-1 ${tint ? "" : "bg-muted"}`}
      style={tint ? { backgroundColor: tint } : undefined}
    >
      <UIText className="text-xs font-medium text-muted-foreground">{children}</UIText>
    </View>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = usePalette();
  return (
    <View className="mb-4 gap-1.5">
      <UIText className="text-sm font-medium text-foreground">{label}</UIText>
      <TextInput
        placeholderTextColor={c.mutedForeground}
        selectionColor={c.primary}
        accessibilityLabel={label}
        {...props}
        className="rounded-xl border border-input bg-card px-3.5 text-[15px] text-foreground"
        style={[
          { minHeight: 48, paddingVertical: 12 },
          props.multiline && { minHeight: 120, textAlignVertical: "top" },
          props.style,
        ]}
      />
    </View>
  );
}
export function Empty({
  icon: Icon,
  title,
  detail,
  children,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  const c = usePalette();
  return (
    <View className="items-center gap-3 px-6 py-10">
      <View className="h-14 w-14 items-center justify-center rounded-2xl bg-accent">
        <Icon size={24} color={c.primary} />
      </View>
      <UIText className="text-center text-base font-semibold text-foreground">{title}</UIText>
      <UIText className="max-w-[360px] text-center text-sm leading-5 text-muted-foreground">
        {detail}
      </UIText>
      {children}
    </View>
  );
}
export function ErrorNotice({ error }: { error?: string }) {
  return error ? (
    <View
      accessibilityRole="alert"
      className="my-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5"
    >
      <UIText className="text-sm leading-5 text-destructive">{error}</UIText>
    </View>
  ) : null;
}
/**
 * Inside a screen route, a Sheet draws as that screen (header title, back button, scrolling body)
 * instead of a pop-up. Only the outermost Sheet does; one nested inside it is a pop-up again.
 */
const SheetAsScreen = createContext<false | "screen" | "page">(false);
/**
 * "screen": the title goes in the stack header. "page": a tab, whose header belongs to the tab
 * bar, so the title is a large heading at the top of the page.
 */
export function SheetsAsScreen({
  as = "screen",
  children,
}: {
  as?: "screen" | "page";
  children: ReactNode;
}) {
  return <SheetAsScreen.Provider value={as}>{children}</SheetAsScreen.Provider>;
}
export function Sheet({
  title,
  subtitle,
  children,
  onClose,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const asScreen = useContext(SheetAsScreen);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 600;
  if (asScreen)
    return (
      <SheetAsScreen.Provider value={false}>
        {asScreen === "screen" && <Stack.Screen options={{ title }} />}
        <KeyboardAwareScrollView
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          contentContainerStyle={{
            padding: compact ? 20 : 28,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            width: "100%",
            maxWidth: wide ? 1050 : 760,
            alignSelf: "center",
          }}
        >
          {asScreen === "page" && (
            <UIText
              className="mb-1.5 text-3xl font-bold tracking-tight text-foreground"
              style={{ marginTop: insets.top + 8 }}
            >
              {title}
            </UIText>
          )}
          {!!subtitle && (
            <UIText className="mb-4 text-sm leading-5 text-muted-foreground">{subtitle}</UIText>
          )}
          {children}
        </KeyboardAwareScrollView>
      </SheetAsScreen.Provider>
    );
  return (
    <Modal transparent animationType={compact ? "slide" : "fade"} visible onRequestClose={onClose}>
      {/* Padding keeps fields in the sheet above the keyboard (Android is edge-to-edge). */}
      <KeyboardAvoidingView
        behavior="padding"
        style={[s.modalShade, compact && { padding: 0, justifyContent: "flex-end" }]}
      >
        <View
          accessibilityViewIsModal
          style={[
            s.sheet,
            wide && { maxWidth: 1050 },
            compact && {
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              paddingBottom: Math.max(insets.bottom, 12),
              maxHeight: "94%",
            },
          ]}
        >
          {compact && (
            <View
              style={{
                alignSelf: "center",
                width: 34,
                height: 4,
                borderRadius: 3,
                backgroundColor: "#D8DBDE",
                marginTop: 10,
              }}
            />
          )}
          <View
            style={[
              s.between,
              { padding: compact ? 20 : 24, borderBottomWidth: 1, borderBottomColor: colors.line },
            ]}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.title}>{title}</Text>
              {!!subtitle && <Text style={s.muted}>{subtitle}</Text>}
            </View>
            <IconButton icon={X} label="Close details" onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: compact ? 20 : 24 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function CheckRow({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-3 py-2"
    >
      <View
        className={`h-5 w-5 items-center justify-center rounded-md border ${
          checked ? "border-primary bg-primary" : "border-input bg-card"
        }`}
      >
        {checked && <Check size={13} color={c.primaryForeground} />}
      </View>
      <UIText className="flex-1 text-[15px] text-foreground">{label}</UIText>
    </Pressable>
  );
}
export function SectionHeading({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const c = usePalette();
  return (
    <View className="mb-4 flex-row items-center justify-between">
      <UIText className="text-base font-semibold text-foreground">{title}</UIText>
      {action && onPress && (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          className="flex-row items-center gap-1"
        >
          <UIText className="text-sm text-primary">{action}</UIText>
          <ArrowUpRight size={13} color={c.primary} />
        </Pressable>
      )}
    </View>
  );
}
export function LinkRow({
  title,
  detail,
  onPress,
  icon: Icon,
  tint,
}: {
  title: string;
  detail?: string;
  onPress: () => void;
  icon: LucideIcon;
  tint?: string;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-xl py-3 active:bg-muted"
    >
      <View
        className={`h-10 w-10 items-center justify-center rounded-xl ${tint ? "" : "bg-accent"}`}
        style={tint ? { backgroundColor: tint } : undefined}
      >
        <Icon size={18} color={tint ? c.foreground : c.primary} />
      </View>
      <View className="flex-1 gap-0.5">
        <UIText className="text-[15px] font-medium text-foreground">{title}</UIText>
        {!!detail && <UIText className="text-xs text-muted-foreground">{detail}</UIText>}
      </View>
      <ChevronRight size={16} color={c.mutedForeground} />
    </Pressable>
  );
}
/** The OpenKitty mascot (assets/kitty.svg), shared by every assistant surface. */
export function Mascot({
  size = 42,
  variant = "sky",
}: {
  size?: number;
  variant?: "sky" | "sand" | "lilac";
}) {
  const palette = {
    sky: "#ECF5FA",
    sand: "#FAF0DF",
    lilac: "#F1ECF9",
  }[variant];
  return (
    <View accessibilityLabel="OpenKitty mascot" style={{ width: size, height: size }}>
      <View
        style={{
          position: "absolute",
          top: size * 0.15,
          left: size * 0.12,
          width: size * 0.76,
          height: size * 0.76,
          borderRadius: size,
          backgroundColor: palette,
        }}
      />
      <Image
        source={require("../assets/kitty.png")}
        resizeMode="contain"
        style={{ width: size, height: size }}
        accessible={false}
      />
    </View>
  );
}
export function dateLabel(value: string, options?: Intl.DateTimeFormatOptions) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-US", options || { month: "short", day: "numeric" });
}
export function timeLabel(value: string, timeZone?: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
}
export { relativeDate } from "./relative-date";

export function resultSummary(value: string) {
  return /^Saved to (?:sample|local) sent mail(?: · .+)?$/.test(value)
    ? "Reply saved in your local Sent mail."
    : value;
}

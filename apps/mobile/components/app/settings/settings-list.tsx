import { ChevronRight, type LucideIcon } from "lucide-react-native";
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useEffect,
} from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, {
  Extrapolation,
  FadeInDown,
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";

/** Fixed icon-tile hues; each tile reads on both the light and the dark tokens. */
export const tints = {
  blue: "#2D7FF9",
  green: "#16A34A",
  amber: "#F59E0B",
  rose: "#F43F5E",
  violet: "#8B5CF6",
  teal: "#14B8A6",
  sky: "#0EA5E9",
  indigo: "#6366F1",
} as const;

/**
 * Rows inside a Section stagger in on mount. Section fills in `index`, `delay` and `last` for its
 * children, so rows are written plainly and still cascade.
 */
export interface RowStagger {
  index?: number;
  delay?: number;
  /** The last row in a card draws no hairline below it. */
  last?: boolean;
}

/** The entering animation every row shares: FadeInDown, 380–440ms, 55ms apart. */
export function rowEntering({ index = 0, delay = 0 }: RowStagger) {
  return FadeInDown.delay(delay + index * 55).duration(400);
}

/** The hairline between rows, inset to the label column (14 padding + 32 tile + 12 gap). */
export function RowHairline({ inset = 58 }: { inset?: number }) {
  return <View style={{ marginLeft: inset }} className="h-px bg-border" />;
}

/** A 32×32 rounded tile: the row's tint at ~12% behind a lucide icon in the full tint. */
export function IconTile({
  icon: Icon,
  tint,
  size = 17,
}: {
  icon: LucideIcon;
  tint: string;
  size?: number;
}) {
  return (
    <View
      className="h-8 w-8 items-center justify-center rounded-[10px]"
      style={{ backgroundColor: `${tint}1F` }}
    >
      <Icon size={size} color={tint} />
    </View>
  );
}

/** The grouped-card container rows sit in (radius 20, 1px border). */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View
      className={`overflow-hidden rounded-[20px] border border-border bg-card ${className ?? ""}`}
    >
      {children}
    </View>
  );
}

/** An uppercase section title, its card of rows, and an optional muted footer. */
export function Section({
  title,
  footer,
  delay = 0,
  children,
}: {
  title: string;
  footer?: string;
  delay?: number;
  children: ReactNode;
}) {
  const items = Children.toArray(children);
  return (
    <View className="gap-2">
      <Animated.View entering={FadeInDown.delay(delay).duration(380)}>
        <Text className="ml-4 text-[13px] font-semibold tracking-[0.5px] text-muted-foreground uppercase">
          {title}
        </Text>
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(delay + 60).duration(420)}>
        <Card>
          {items.map((item, index) =>
            isValidElement(item)
              ? cloneElement(item as ReactElement<RowStagger>, {
                  delay: delay + 120,
                  index,
                  last: index === items.length - 1,
                })
              : item,
          )}
        </Card>
      </Animated.View>
      {footer ? (
        <Animated.View entering={FadeInDown.delay(delay + 160).duration(380)}>
          <Text className="mx-4 text-[13px] leading-[18px] text-muted-foreground">{footer}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** A row that pushes a screen: icon tile, label, optional value, chevron. */
export function LinkRow({
  icon,
  tint,
  label,
  value,
  onPress,
  destructive,
  ...stagger
}: RowStagger & {
  icon: LucideIcon;
  tint: string;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const c = usePalette();
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}, ${value}` : label}
        onPress={onPress}
        className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-1 active:bg-muted"
      >
        <IconTile icon={icon} tint={tint} />
        <Text
          numberOfLines={1}
          className={`flex-1 text-[16px] font-medium ${destructive ? "text-destructive" : "text-foreground"}`}
        >
          {label}
        </Text>
        {!!value && (
          <Text numberOfLines={1} className="max-w-[45%] text-[15px] text-muted-foreground">
            {value}
          </Text>
        )}
        <ChevronRight size={18} color={destructive ? c.destructive : c.mutedForeground} />
      </Pressable>
      {!stagger.last && <RowHairline />}
    </Animated.View>
  );
}

/** The whole row toggles the switch; the switch itself stays a plain visual. */
export function SwitchRow({
  icon,
  tint,
  label,
  value,
  onChange,
  ...stagger
}: RowStagger & {
  icon: LucideIcon;
  tint: string;
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
        onPress={() => onChange(!value)}
        className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-1 active:bg-muted"
      >
        <IconTile icon={icon} tint={tint} />
        <Text numberOfLines={2} className="flex-1 text-[16px] font-medium text-foreground">
          {label}
        </Text>
        <SpringSwitch checked={value} />
      </Pressable>
      {!stagger.last && <RowHairline />}
    </Animated.View>
  );
}

/**
 * A 51×31 spring switch with a 27px thumb, matching the platform control. The track interpolates
 * muted→primary; the thumb stays white in both themes, like the platform control's.
 */
export function SpringSwitch({
  checked,
  disabled = false,
}: {
  checked: boolean;
  disabled?: boolean;
}) {
  const c = usePalette();
  const progress = useSharedValue(checked ? 1 : 0);
  useEffect(() => {
    progress.value = withSpring(checked ? 1 : 0, { damping: 20, stiffness: 300 });
  }, [checked, progress]);
  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.muted, c.primary]),
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.value, [0, 1], [0, 20]) }],
  }));
  return (
    <Animated.View
      style={[trackStyle, disabled ? { opacity: 0.4 } : null]}
      className="h-[31px] w-[51px]"
    >
      <Animated.View
        style={[thumbStyle, { left: 2 }]}
        className="absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white"
      />
    </Animated.View>
  );
}

/** A read-only row: icon tile, label, value on the right (the "About" facts). */
export function ValueRow({
  icon,
  tint,
  label,
  value,
  ...stagger
}: RowStagger & { icon: LucideIcon; tint: string; label: string; value: string }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-1">
        <IconTile icon={icon} tint={tint} />
        <Text numberOfLines={1} className="flex-1 text-[16px] font-medium text-foreground">
          {label}
        </Text>
        <Text
          numberOfLines={1}
          className="max-w-[55%] text-right text-[15px] text-muted-foreground"
        >
          {value}
        </Text>
      </View>
      {!stagger.last && <RowHairline />}
    </Animated.View>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

/**
 * A segmented control with a sliding thumb (spring). Radio semantics: the container is a radio
 * group and each option a radio, so screen readers announce the checked choice.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  const c = usePalette();
  const count = options.length;
  const progress = useSharedValue(
    Math.max(
      options.findIndex((o) => o.value === value),
      0,
    ),
  );
  useEffect(() => {
    const next = options.findIndex((o) => o.value === value);
    if (next >= 0) progress.value = withSpring(next, { damping: 20, stiffness: 260 });
  }, [options, value, progress]);
  // The thumb is one segment wide inside a track inset like the labels; translating it by 100% of
  // its own width moves it exactly one segment over.
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${progress.value * 100}%` }],
  }));
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row rounded-[14px] bg-muted p-1"
    >
      <View pointerEvents="none" className="absolute top-1 bottom-1 left-1 right-1">
        <Animated.View
          style={[{ width: `${100 / count}%` }, thumbStyle]}
          className="h-full rounded-[10px] border border-border bg-card"
        />
      </View>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked }}
            onPress={() => onChange(option.value)}
            className="h-11 flex-1 flex-row items-center justify-center gap-1.5"
          >
            {option.icon ? (
              <option.icon size={16} color={checked ? c.foreground : c.mutedForeground} />
            ) : null}
            <Text
              numberOfLines={1}
              className={`text-[13px] font-semibold ${checked ? "text-foreground" : "text-muted-foreground"}`}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The body of a pushed settings screen: padded, keyboard-aware, centred on wide layouts. */
export function SettingsScreenBody({
  children,
  maxWidth = 560,
}: {
  children: ReactNode;
  maxWidth?: number;
}) {
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      contentContainerStyle={{
        paddingTop: 16,
        paddingBottom: 44,
        paddingHorizontal: 20,
        width: "100%",
        maxWidth,
        alignSelf: "center",
      }}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}

/**
 * A tab's scrolling page with an iOS-style large title: the 34px title fades out over the first
 * 34px of scroll while a compact bar (fill + hairline, then its title) fades in. Draws edge to
 * edge via `useSafeAreaInsets`, not a SafeAreaView.
 */
export function LargeTitleScrollView({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const c = usePalette();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 34], [1, 0], Extrapolation.CLAMP),
  }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [6, 34], [0, 1], Extrapolation.CLAMP),
  }));
  const compactTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [26, 50], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [26, 50], [6, 0], Extrapolation.CLAMP) }],
  }));
  return (
    <View className="flex-1 bg-background">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        className="flex-1"
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 44,
          paddingHorizontal: 20,
          width: "100%",
          maxWidth: 560,
          alignSelf: "center",
        }}
      >
        <Animated.Text
          accessibilityRole="header"
          style={[{ fontSize: 34, fontWeight: "800", letterSpacing: -1 }, largeTitleStyle]}
          className="pb-1 pl-1 text-foreground"
        >
          {title}
        </Animated.Text>
        {children}
      </Animated.ScrollView>
      <View
        pointerEvents="none"
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
        className="absolute inset-x-0 top-0 z-10"
      >
        <Animated.View
          style={[
            barStyle,
            {
              backgroundColor: c.background,
              borderBottomColor: c.border,
              borderBottomWidth: StyleSheet.hairlineWidth,
            },
          ]}
          className="absolute inset-0"
        />
        <Animated.View style={compactTitleStyle} className="h-full items-center justify-center">
          <Text className="text-[17px] font-semibold text-foreground">{title}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

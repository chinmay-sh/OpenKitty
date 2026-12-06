import { createGenerativeUI } from "@copilotkit/react-native/generative-ui";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Check,
  Circle,
  Coins,
  ExternalLink,
  Info,
  type LucideIcon,
  Minus,
  Star,
  TriangleAlert,
} from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Linking, Pressable, ScrollView, View, type ViewStyle } from "react-native";
import { z } from "zod";
import { Text } from "@/components/ui/text";
import { type Palette, usePalette } from "@/src/theme/palette";
import { isSafeAssistantUrl } from "./assistant-markdown";

/**
 * What the agent can draw in chat with CopilotKit's `render_ui` tool: the catalog that
 * `<GenerativeUIProvider ui={generativeUI}>` in app/_layout.tsx sends with each run. Every
 * component is a card in the style of the chat's other cards.
 *
 * Props stay flat and JSON-friendly. `child()` and `childList()` return zod 3 schemas, which this
 * app's zod 4 cannot hold, so no component nests another. Every string and array is bounded and
 * every prop describes itself, so the model knows what to send and a card stays small.
 */

/** A string prop with a ceiling, so one value cannot make a card enormous. */
function boundedText(max: number, description: string) {
  return z.string().max(max).describe(description);
}

const CARD_BASE = "gap-3 rounded-2xl border border-border p-4";
const CARD = `${CARD_BASE} bg-card`;
const TITLE = "text-[15px] font-semibold text-foreground";
// A title that shares a row with an icon needs flex-1, or a long one overflows instead of wrapping.
const ROW_TITLE = `flex-1 ${TITLE}`;
const SECONDARY = "text-sm text-muted-foreground";
const CAPTION = "text-xs text-muted-foreground";

/**
 * Rows with React keys for a list the model sends without ids: the row's own text behind the
 * number of earlier rows with that text, so repeats never share a key. Keys from content keep a
 * row's identity when the agent reorders or updates its list.
 */
function withKeys<T>(items: readonly T[], text: (item: T) => string) {
  const seen = new Map<string, number>();
  return items.map((item, index) => {
    const value = text(item);
    const nth = seen.get(value) ?? 0;
    seen.set(value, nth + 1);
    return { item, key: `${nth}:${value}`, last: index === items.length - 1 };
  });
}

/** A card with an optional title; the title is a header to screen readers. */
function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View className={CARD}>
      {!!title && (
        <Text accessibilityRole="header" className={TITLE}>
          {title}
        </Text>
      )}
      {children}
    </View>
  );
}

const TONES = ["default", "success", "warning", "danger"] as const;
type Tone = (typeof TONES)[number];
const INFO_ICONS = ["info", "check", "alert", "star", "calendar", "money"] as const;
type InfoIcon = (typeof INFO_ICONS)[number];

const infoCardProps = z.object({
  title: boundedText(120, "The point in a few words, for example: Flight confirmed."),
  body: boundedText(
    800,
    "One to three plain sentences that explain it. Leave it out when the title is the whole message.",
  ).optional(),
  tone: z
    .enum(TONES)
    .optional()
    .describe(
      "How the card should read: success for a result, warning for something to watch, danger for a problem or risk, default for anything else.",
    ),
  icon: z
    .enum(INFO_ICONS)
    .optional()
    .describe("The icon beside the title. Leave it out to get the one that matches the tone."),
});
type InfoCardProps = z.infer<typeof infoCardProps>;

/**
 * How each tone looks: its icon, the palette colour of the icon, and the classes of the card. A
 * tone's card is one class string with a single background, so no two backgrounds compete.
 */
const TONE = {
  default: { icon: Info, color: "primary", card: `${CARD_BASE} bg-primary/10` },
  success: { icon: Check, color: "primary", card: `${CARD_BASE} bg-primary/10` },
  warning: { icon: TriangleAlert, color: "warmForeground", card: `${CARD_BASE} bg-warm` },
  danger: { icon: TriangleAlert, color: "destructive", card: `${CARD_BASE} bg-destructive/10` },
} satisfies Record<Tone, { icon: LucideIcon; color: keyof Palette; card: string }>;

const INFO_ICON = {
  info: Info,
  check: Check,
  alert: TriangleAlert,
  star: Star,
  calendar: Calendar,
  money: Coins,
} satisfies Record<InfoIcon, LucideIcon>;

/** A highlighted summary or callout. */
function InfoCard({ title, body, tone = "default", icon }: InfoCardProps) {
  const c = usePalette();
  const look = TONE[tone];
  const Icon = icon ? INFO_ICON[icon] : look.icon;
  return (
    <View className={look.card}>
      <View className="flex-row items-center gap-2.5">
        <Icon size={18} color={c[look.color]} />
        <Text accessibilityRole="header" className={ROW_TITLE}>
          {title}
        </Text>
      </View>
      {body ? <Text className={SECONDARY}>{body}</Text> : null}
    </View>
  );
}

const TRENDS = ["up", "down", "flat"] as const;
type Trend = (typeof TRENDS)[number];

const statGridProps = z.object({
  title: boundedText(
    120,
    "What the numbers are about, for example: This week. Leave it out when the labels say it.",
  ).optional(),
  stats: z
    .array(
      z.object({
        label: boundedText(60, "What the number is, for example: New signups."),
        value: boundedText(
          40,
          "The number or short value as text, for example: 1,284, $3.2k or 98%.",
        ),
        hint: boundedText(
          120,
          "Context under the number, for example: last 7 days, or across 3 projects.",
        ).optional(),
        trend: z
          .enum(TRENDS)
          .optional()
          .describe(
            "The direction since the period before, drawn as a small arrow beside the value.",
          ),
      }),
    )
    .min(1)
    .max(8)
    .describe("One to eight numbers, the most important first."),
});
type StatGridProps = z.infer<typeof statGridProps>;

const TREND = {
  up: { icon: ArrowUpRight, color: "primary" },
  down: { icon: ArrowDownRight, color: "destructive" },
  flat: { icon: Minus, color: "mutedForeground" },
} satisfies Record<Trend, { icon: LucideIcon; color: keyof Palette }>;

/** Two tiles to a row at any width: a tile starts at 45% and grows to share the rest. */
const TILE: ViewStyle = { flexGrow: 1, flexBasis: 0, minWidth: "45%" };

/** Key numbers as a grid of tiles. */
function StatGrid({ title, stats }: StatGridProps) {
  const c = usePalette();
  return (
    <Card title={title}>
      <View className="flex-row flex-wrap gap-3">
        {withKeys(stats, (stat) => stat.label).map(({ item: stat, key }) => {
          const TrendIcon = stat.trend ? TREND[stat.trend].icon : undefined;
          const trendColor = stat.trend ? c[TREND[stat.trend].color] : undefined;
          return (
            <View key={key} style={TILE} className="gap-1 rounded-xl bg-muted p-3">
              <View className="flex-row items-center gap-1.5">
                <Text className="flex-1 text-[22px] font-semibold leading-7 text-foreground">
                  {stat.value}
                </Text>
                {TrendIcon ? <TrendIcon size={16} color={trendColor} /> : null}
              </View>
              <Text className="text-[13px] text-muted-foreground">{stat.label}</Text>
              {stat.hint ? <Text className={CAPTION}>{stat.hint}</Text> : null}
            </View>
          );
        })}
        {/* An odd count keeps the last tile in its column instead of stretching it. */}
        {stats.length % 2 === 1 && <View style={TILE} />}
      </View>
    </Card>
  );
}

const itemListProps = z.object({
  title: boundedText(
    120,
    "What the list holds, for example: Top results. Leave it out when the rows make it clear.",
  ).optional(),
  items: z
    .array(
      z.object({
        title: boundedText(160, "The name of the result or option."),
        subtitle: boundedText(
          240,
          "One line of detail under the title, such as a price, a date or the line that matched.",
        ).optional(),
        meta: boundedText(
          120,
          "Small facts after the subtitle, such as a source, an author or a reading time.",
        ).optional(),
        url: boundedText(
          2048,
          "A web link that opens when the row is tapped: an absolute http:// or https:// URL. Any other value shows the row without a link.",
        ).optional(),
      }),
    )
    .min(1)
    .max(20)
    .describe("One to twenty rows, the best or most relevant first."),
});
type ItemListProps = z.infer<typeof itemListProps>;
type Item = ItemListProps["items"][number];

/**
 * One row. Only a safe http(s) link opens, so the model cannot send the phone to another app or
 * scheme. The schema stays lenient on purpose: a rejected prop would hide the whole list, while a
 * bad link here only costs its row the link.
 */
function ItemRow({ item, onOpen }: { item: Item; onOpen: (url: string) => void }) {
  const c = usePalette();
  const url = item.url && isSafeAssistantUrl(item.url) ? item.url : undefined;
  const content = (
    <View className="flex-1 gap-0.5">
      <Text className="text-[15px] font-medium text-foreground">{item.title}</Text>
      {item.subtitle ? <Text className={SECONDARY}>{item.subtitle}</Text> : null}
      {item.meta ? <Text className={CAPTION}>{item.meta}</Text> : null}
    </View>
  );
  if (!url) return <View className="py-3">{content}</View>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens in the browser"
      onPress={() => onOpen(url)}
      className="flex-row items-center gap-3 py-3 active:opacity-70"
    >
      {content}
      <ExternalLink size={14} color={c.primary} />
    </Pressable>
  );
}

/** A list of results or options, each row with an optional link. */
function ItemList({ title, items }: ItemListProps) {
  const [linkError, setLinkError] = useState("");
  function open(url: string) {
    setLinkError("");
    void Linking.openURL(url).catch((error: unknown) =>
      setLinkError(error instanceof Error ? error.message : String(error)),
    );
  }
  return (
    <Card title={title}>
      {withKeys(items, (item) => item.title).map(({ item, key, last }) => (
        <View key={key}>
          <ItemRow item={item} onOpen={open} />
          {!last && <View className="h-px bg-border" />}
        </View>
      ))}
      {!!linkError && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {linkError}
        </Text>
      )}
    </Card>
  );
}

const dataTableProps = z.object({
  title: boundedText(
    120,
    "What is being compared, for example: Plans compared. Leave it out when the columns say it.",
  ).optional(),
  columns: z
    .array(boundedText(60, "A column heading: the attribute that every row is compared on."))
    .min(1)
    .max(5)
    .describe("The attributes compared, in order. Name the item in the first column."),
  rows: z
    .array(
      z
        .array(boundedText(200, "The value of this row for this column, as short text."))
        .min(1)
        .max(5)
        .describe("One row, with a cell for each column in column order."),
    )
    .min(1)
    .max(30)
    .describe("One to thirty rows, one per item."),
});
type DataTableProps = z.infer<typeof dataTableProps>;

// Text wraps inside a cell, so a cell is the one thing here with a fixed width.
const CELL_WIDTH = 140;
/** When the columns would overrun the card by less than this, they share the card instead. */
const FIT_SLACK = 30;

/** The width of one column: at least CELL_WIDTH, or the card split evenly when that nearly fits. */
function cellWidth(width: number, count: number) {
  const share = Math.floor(width / count);
  return share >= CELL_WIDTH - FIT_SLACK ? share : CELL_WIDTH;
}

/** A comparison table: as wide as its columns, and scrolling sideways when they overrun the card. */
function DataTable({ title, columns, rows }: DataTableProps) {
  // The scroll view reports its width, so a narrow table can fill the card and a wide one scroll.
  const [width, setWidth] = useState(0);
  // One width for every column keeps them lined up from row to row.
  // Fixed widths: growing cells let one column take the spare room (seen on web).
  const cellStyle: ViewStyle = { width: cellWidth(width, columns.length), flexShrink: 0 };
  return (
    <Card title={title}>
      <ScrollView
        horizontal
        // Keyboard users can reach and scroll a table that is wider than the card.
        focusable
        accessibilityLabel={title ? `${title} table` : "Table"}
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {/* Content-sized and never shrunk, so a wide table makes the scroll view scroll rather than
            clip; columns fill the card's width when they fit. */}
        <View style={{ flexShrink: 0 }}>
          <View className="flex-row">
            {withKeys(columns, (column) => column).map(({ item: column, key }) => (
              <View key={key} style={cellStyle} className="pb-2 pr-3">
                <Text className="text-xs font-medium text-muted-foreground">{column}</Text>
              </View>
            ))}
          </View>
          <View className="h-px bg-border" />
          {withKeys(rows, (cells) => cells.join("\u001f")).map(({ item: cells, key, last }) => (
            <View key={key}>
              <View className="flex-row">
                {withKeys(cells, (text) => text).map(({ item: value, key: cellKey }, column) => (
                  <View key={cellKey} style={cellStyle} className="justify-center py-2.5 pr-3">
                    <Text
                      className={
                        column === 0
                          ? "text-sm font-medium text-foreground"
                          : "text-sm text-foreground"
                      }
                    >
                      {value}
                    </Text>
                  </View>
                ))}
              </View>
              {!last && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}

const checklistProps = z.object({
  title: boundedText(
    120,
    "What the steps or tasks add up to, for example: Setup steps. Leave it out when the items say it.",
  ).optional(),
  items: z
    .array(
      z.object({
        text: boundedText(240, "One step or task, starting with a verb."),
        done: z.boolean().describe("True when the step is complete."),
      }),
    )
    .min(1)
    .max(20)
    .describe("One to twenty items in order."),
});
type ChecklistProps = z.infer<typeof checklistProps>;

// Text lines are 24 high here; this centres an 18-pixel icon on the first one.
const ICON_ALIGN: ViewStyle = { marginTop: 3 };

/** Steps or a to-do list, each item done or open. */
function Checklist({ title, items }: ChecklistProps) {
  const c = usePalette();
  return (
    <Card title={title}>
      {withKeys(items, (item) => item.text).map(({ item, key }) => (
        <View
          key={key}
          accessible
          accessibilityLabel={`${item.done ? "Done" : "Not done"}: ${item.text}`}
          className="flex-row items-start gap-3"
        >
          {item.done ? (
            <Check size={18} color={c.primary} style={ICON_ALIGN} />
          ) : (
            <Circle size={18} color={c.mutedForeground} style={ICON_ALIGN} />
          )}
          <Text
            className={`flex-1 text-[15px] leading-6 ${
              item.done ? "text-muted-foreground line-through" : "text-foreground"
            }`}
          >
            {item.text}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const keyValueProps = z.object({
  title: boundedText(
    120,
    "What the details describe, for example: Order 1042. Leave it out when the rows say it.",
  ).optional(),
  rows: z
    .array(
      z.object({
        label: boundedText(80, "The name of the field, for example: Total."),
        value: boundedText(400, "What the field holds, as text."),
      }),
    )
    .min(1)
    .max(20)
    .describe("One to twenty rows, in the order a receipt would show them."),
});
type KeyValueProps = z.infer<typeof keyValueProps>;

/** The details of one thing, a label on the left and its value on the right. */
function KeyValue({ title, rows }: KeyValueProps) {
  return (
    <Card title={title}>
      {withKeys(rows, (row) => row.label).map(({ item: row, key }) => (
        <View key={key} className="flex-row items-start gap-4">
          <Text className={`flex-1 ${SECONDARY}`}>{row.label}</Text>
          <Text className="flex-1 text-right text-sm text-foreground">{row.value}</Text>
        </View>
      ))}
    </Card>
  );
}

const progressBarsProps = z.object({
  title: boundedText(
    120,
    "What the progress is toward, for example: Monthly usage. Leave it out when the labels say it.",
  ).optional(),
  bars: z
    .array(
      z.object({
        label: boundedText(80, "What is measured, for example: Storage used."),
        value: z
          .number()
          .min(0)
          .max(100)
          .describe("How far along it is, in percent from 0 to 100."),
        caption: boundedText(
          160,
          "A detail under the bar, such as the amounts behind the percent.",
        ).optional(),
      }),
    )
    .min(1)
    .max(8)
    .describe("One to eight bars, in the order that matters."),
});
type ProgressBarsProps = z.infer<typeof progressBarsProps>;

/** Progress toward one or more goals, as a bar per goal. */
function ProgressBars({ title, bars }: ProgressBarsProps) {
  return (
    <Card title={title}>
      {withKeys(bars, (bar) => bar.label).map(({ item: bar, key }) => {
        const percent = Math.round(Math.min(100, Math.max(0, bar.value)));
        return (
          <View
            key={key}
            accessible
            accessibilityLabel={`${bar.label}: ${percent}%${bar.caption ? `. ${bar.caption}` : ""}`}
            className="gap-1.5"
          >
            <View className="flex-row items-center gap-3">
              <Text className="flex-1 text-sm font-medium text-foreground">{bar.label}</Text>
              <Text className={SECONDARY}>{percent}%</Text>
            </View>
            <View className="h-2 overflow-hidden rounded-full bg-muted">
              <View className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </View>
            {bar.caption ? <Text className={CAPTION}>{bar.caption}</Text> : null}
          </View>
        );
      })}
    </Card>
  );
}

const timelineProps = z.object({
  title: boundedText(
    120,
    "What the schedule or sequence is, for example: Tomorrow. Leave it out when the events say it.",
  ).optional(),
  events: z
    .array(
      z.object({
        time: boundedText(
          60,
          "When it happens: a time such as 9:30 AM, a date, or a short label such as Day 1.",
        ),
        title: boundedText(160, "What happens."),
        detail: boundedText(400, "One or two sentences of detail.").optional(),
      }),
    )
    .min(1)
    .max(20)
    .describe("One to twenty events in order, earliest first."),
});
type TimelineProps = z.infer<typeof timelineProps>;

/** A schedule or sequence of events, with a dot and line down the left. */
function Timeline({ title, events }: TimelineProps) {
  return (
    <Card title={title}>
      {/* No gap between events, or the line would break where one row ends and the next begins. */}
      <View>
        {withKeys(events, (event) => `${event.time} ${event.title}`).map(
          ({ item: event, key, last }) => (
            <View key={key} className="flex-row gap-3">
              <View className="items-center">
                <View className="mt-0.5 h-2.5 w-2.5 rounded-full bg-primary" />
                {last ? null : <View className="my-1 w-px grow bg-border" />}
              </View>
              <View className={`flex-1 gap-0.5 ${last ? "" : "pb-4"}`}>
                <Text className={CAPTION}>{event.time}</Text>
                <Text className="text-[15px] font-medium text-foreground">{event.title}</Text>
                {event.detail ? <Text className={SECONDARY}>{event.detail}</Text> : null}
              </View>
            </View>
          ),
        )}
      </View>
    </Card>
  );
}

export const generativeUI = createGenerativeUI({
  id: "openkitty/chat@1",
  components: {
    InfoCard: {
      component: InfoCard,
      description:
        "A highlighted callout for one key point, result or warning; use it to make a single conclusion or alert stand out.",
      props: infoCardProps,
    },
    StatGrid: {
      component: StatGrid,
      description:
        "Key numbers at a glance as a grid of tiles; use it for counts, amounts and rates, each with a label.",
      props: statGridProps,
    },
    ItemList: {
      component: ItemList,
      description:
        "A list of results or options with an optional link per row; use it for search results, matches or things to choose from.",
      props: itemListProps,
    },
    DataTable: {
      component: DataTable,
      description:
        "A table that compares several items across the same attributes; use it when the user wants options side by side.",
      props: dataTableProps,
    },
    Checklist: {
      component: Checklist,
      description:
        "Steps or a to-do list where each item is done or open; use it for instructions, setup steps and task status.",
      props: checklistProps,
    },
    KeyValue: {
      component: KeyValue,
      description:
        "The details of one thing as label and value rows; use it for an order, booking, account or settings summary.",
      props: keyValueProps,
    },
    ProgressBars: {
      component: ProgressBars,
      description:
        "Progress toward goals as bars from 0 to 100 percent; use it for usage, completion and targets.",
      props: progressBarsProps,
    },
    Timeline: {
      component: Timeline,
      description:
        "A sequence of events in order with a time each; use it for schedules, itineraries and change history.",
      props: timelineProps,
    },
  },
});

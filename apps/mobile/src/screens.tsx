import { ChevronRight, Clock3, type LucideIcon, ShieldCheck } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { relativeDate } from "@/src/relative-date";
import { usePalette } from "@/src/theme/palette";
import { dateLabel, resultSummary, timeLabel } from "./ui";
import { useWorkspace } from "./workspace";

function Badge({ label, tone }: { label: string; tone?: "review" | "failed" }) {
  const cls =
    tone === "failed"
      ? "bg-destructive/10 text-destructive"
      : tone === "review"
        ? "bg-accent text-primary"
        : "bg-muted text-muted-foreground";
  const [bg, fg] = [cls.split(" ")[0], cls.split(" ")[1]];
  return (
    <View className={`rounded-full px-2.5 py-1 ${bg}`}>
      <Text className={`text-xs font-medium capitalize ${fg}`}>{label}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2.5">
      <Text className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}

function EmptyState({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
}) {
  const c = usePalette();
  return (
    <View className="items-center gap-2 rounded-2xl border border-border bg-card px-6 py-10">
      <Icon size={24} color={c.primary} />
      <Text className="text-center text-base font-semibold text-foreground">{title}</Text>
      <Text className="text-center text-sm text-muted-foreground">{detail}</Text>
    </View>
  );
}

export function ActivityScreen() {
  const { workspace: w, open } = useWorkspace();
  const c = usePalette();
  const [filter, setFilter] = useState("all");
  const pending = w.actions.filter((a) => a.status === "awaiting_review");
  const actions = w.actions.filter((a) => filter === "all" || a.status === "awaiting_review");
  const tabs = [
    ["all", "All activity"],
    ["review", `Needs review · ${pending.length}`],
  ] as const;
  return (
    <View className="gap-5">
      <View className="flex-row gap-1 rounded-xl bg-muted p-1">
        {tabs.map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === key }}
            onPress={() => setFilter(key)}
            className={`min-h-11 flex-1 items-center justify-center rounded-lg px-2 ${
              filter === key ? "bg-card" : ""
            }`}
          >
            <Text
              className={`text-sm font-medium ${
                filter === key ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {actions.length > 0 && (
        <Section title="Your actions">
          <View className="overflow-hidden rounded-2xl border border-border bg-card">
            {actions.map((a, i) => (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                onPress={() => open({ type: "review", action: a })}
                className={`min-h-14 flex-row items-center gap-3 px-4 py-3.5 active:bg-muted ${
                  i ? "border-t border-border" : ""
                }`}
              >
                <View className="flex-1 gap-0.5">
                  <Text className="text-[15px] text-foreground">{a.title}</Text>
                  <Text className="text-xs text-muted-foreground">{relativeDate(a.createdAt)}</Text>
                </View>
                <Badge
                  label={a.status.replace(/_/g, " ")}
                  tone={
                    a.status === "failed"
                      ? "failed"
                      : a.status === "awaiting_review"
                        ? "review"
                        : undefined
                  }
                />
                <ChevronRight size={16} color={c.mutedForeground} />
              </Pressable>
            ))}
          </View>
        </Section>
      )}
      {filter === "all" && (
        <Section title="Workspace timeline">
          {w.activity.length ? (
            <View className="gap-4 pl-1">
              {w.activity.map((a) => (
                <View key={a.id} className="flex-row gap-3">
                  <View className="items-center">
                    <View className="mt-1.5 h-2 w-2 rounded-full bg-primary" />
                    <View className="mt-1 w-px flex-1 bg-border" />
                  </View>
                  <View className="flex-1 gap-0.5 pb-1">
                    <Text className="text-xs text-muted-foreground">
                      {dateLabel(a.date)} · {timeLabel(a.date)} · {a.status}
                    </Text>
                    <Text className="text-[15px] text-foreground">{a.title}</Text>
                    <Text className="text-sm leading-5 text-muted-foreground">
                      {resultSummary(a.detail)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <EmptyState
              icon={Clock3}
              title="The beginning of something lighter"
              detail="Your actions and their results will be recorded here."
            />
          )}
        </Section>
      )}
      {filter === "review" && !actions.length && (
        <EmptyState
          icon={ShieldCheck}
          title="You’re all caught up"
          detail="When an email or calendar change needs your approval, it will appear here."
        />
      )}
    </View>
  );
}

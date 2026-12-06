import { router } from "expo-router";
import {
  ChevronRight,
  CircleDollarSign,
  Eye,
  Heart,
  Lightbulb,
  Plus,
  RefreshCw,
  Target,
  Users,
} from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Page } from "@/components/app/page";
import { Text } from "@/components/ui/text";
import { AgentStatus, IdeaCard, statusLabel } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { everyLabel } from "@/src/plural";
import { usePalette } from "@/src/theme/palette";
import { Empty, ErrorNotice } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

const views = [
  { id: "ideas", label: "Ideas" },
  { id: "goals", label: "Goals" },
  { id: "tracking", label: "Tracking" },
] as const;
type View_ = (typeof views)[number]["id"];

export default function PlansTab() {
  const [view, setView] = useState<View_>("ideas");
  return (
    <Page title="Plans">
      <View className="gap-6">
        <AgentStatus />
        <View accessibilityRole="tablist" className="flex-row rounded-xl bg-muted p-1">
          {views.map((v) => (
            <Pressable
              key={v.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === v.id }}
              onPress={() => setView(v.id)}
              className={`flex-1 items-center rounded-lg py-2 ${view === v.id ? "bg-card" : ""}`}
            >
              <Text
                className={`text-sm ${view === v.id ? "font-semibold text-foreground" : "text-muted-foreground"}`}
              >
                {v.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {view === "ideas" ? <Ideas /> : view === "goals" ? <Goals /> : <Tracking />}
      </View>
    </Page>
  );
}

function Ideas() {
  const { data, mutate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const c = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function findIdeas() {
    setBusy(true);
    setError("");
    try {
      await mutate("/ideas/refresh", {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const ideas = data?.ideas.filter((idea) => idea.status === "new") || [];
  const started = data?.ideas.filter((idea) => idea.status === "accepted") || [];
  return (
    <View className="gap-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm text-muted-foreground">From your connected apps</Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void findIdeas()}
          className="flex-row items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 active:opacity-70"
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <RefreshCw size={14} color={c.foreground} />
          )}
          <Text className="text-sm font-medium text-foreground">Find ideas</Text>
        </Pressable>
      </View>
      <ErrorNotice error={error} />
      {ideas.length > 0 && (
        <View className="rounded-2xl border border-border bg-card px-4">
          {ideas.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} />
          ))}
        </View>
      )}
      {!ideas.length && (
        <Empty
          icon={Lightbulb}
          title="Room for a good idea"
          detail="Find ideas from the sources you have granted access to. Each suggestion includes its evidence."
        />
      )}
      {started.length > 0 && (
        <View className="gap-2">
          <SectionTitle>Started</SectionTitle>
          {started.map((idea) => (
            <Row
              key={idea.id}
              title={idea.title}
              detail="Started"
              onPress={
                idea.taskId
                  ? () => open({ type: "task", taskId: idea.taskId as string })
                  : undefined
              }
            />
          ))}
        </View>
      )}
    </View>
  );
}

const categories = [
  { name: "Health", icon: Heart, tint: "#F43F5E" },
  { name: "Relationships", icon: Users, tint: "#8B5CF6" },
  { name: "Finances", icon: CircleDollarSign, tint: "#16A34A" },
  { name: "Something else", icon: Target, tint: "#2D7FF9" },
];

function Goals() {
  const { data } = useAgentWorkspace();
  const goals = data?.goals || [];
  return (
    <View className="gap-5">
      <View className="gap-2">
        {goals.map((goal) => (
          <Row
            key={goal.id}
            title={goal.title}
            detail={goal.description || statusLabel(goal.status)}
            done={goal.status === "completed"}
            onPress={() => router.push({ pathname: "/plans/goal/[id]", params: { id: goal.id } })}
          />
        ))}
        {!goals.length && (
          <Empty
            icon={Target}
            title="Big plans start with one step"
            detail="Create a goal and your agent breaks it into milestones it can help with."
          />
        )}
      </View>
      <View className="gap-2">
        <SectionTitle>Create a goal</SectionTitle>
        <View className="flex-row flex-wrap gap-2">
          {categories.map((item) => (
            <Pressable
              key={item.name}
              accessibilityRole="button"
              accessibilityLabel={`Create ${item.name.toLowerCase()} goal`}
              onPress={() =>
                router.push({ pathname: "/plans/new-goal", params: { category: item.name } })
              }
              className="flex-row items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 active:opacity-70"
            >
              <item.icon size={16} color={item.tint} />
              <Text className="text-sm text-foreground">{item.name}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

function Tracking() {
  const { data } = useAgentWorkspace();
  const c = usePalette();
  const monitors = data?.monitors || [];
  return (
    <View className="gap-4">
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/plans/track")}
        className="flex-row items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 active:opacity-80"
      >
        <Plus size={18} color={c.primaryForeground} />
        <Text className="text-[15px] font-semibold text-primary-foreground">Track a page</Text>
      </Pressable>
      {monitors.map((m) => (
        <Row
          key={m.id}
          title={m.title}
          detail={
            m.status === "active"
              ? `Checking ${everyLabel(m.intervalMinutes)}`
              : statusLabel(m.status)
          }
          icon={<Eye size={17} color="#14B8A6" />}
          onPress={() => router.push({ pathname: "/plans/monitor/[id]", params: { id: m.id } })}
        />
      ))}
      {!monitors.length && (
        <Empty
          icon={Eye}
          title="Nothing tracked yet"
          detail="Ticket prices, a reservation, a page you're watching: your agent checks it and tells you when it changes."
        />
      )}
    </View>
  );
}

function Row({
  title,
  detail,
  onPress,
  done,
  icon,
}: {
  title: string;
  detail?: string;
  onPress?: () => void;
  done?: boolean;
  icon?: ReactNode;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!onPress}
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
    >
      {icon ?? (
        <View
          className={`h-5 w-5 rounded-full border-2 ${done ? "border-success bg-success" : "border-border"}`}
        />
      )}
      <View className="flex-1 gap-0.5">
        <Text className="text-[15px] font-medium text-foreground">{title}</Text>
        {!!detail && (
          <Text numberOfLines={2} className="text-sm text-muted-foreground">
            {detail}
          </Text>
        )}
      </View>
      {!!onPress && <ChevronRight size={18} color={c.mutedForeground} />}
    </Pressable>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </Text>
  );
}

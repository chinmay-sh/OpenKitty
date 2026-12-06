import { ArrowRight, Check, ChevronRight, FileText, Globe2, Mail, User } from "lucide-react-native";
import { useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { TaskRow } from "@/components/app/tasks/task-row";
import { ButtonSpinner, ButtonText, Button as UIButton } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Text as UIText } from "@/components/ui/text";
import { Textarea, TextareaInput } from "@/components/ui/textarea";
import { usePalette } from "@/src/theme/palette";
import type {
  AgentArtifact,
  AgentTask,
  Evidence,
  Goal,
  Idea,
  Monitor,
} from "../../../packages/domain/src/agent";
import { useAgentWorkspace } from "./agent-workspace";
import { everyLabel, plural } from "./plural";
import {
  defaultScheduleDraft,
  type ScheduleDraft,
  ScheduleFields,
  scheduleFromDraft,
} from "./schedule-fields";
import { Sheet } from "./ui";
import { useWorkspace } from "./workspace";

export function statusLabel(value: string) {
  return value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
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
function _activeTask(task: AgentTask) {
  return !["succeeded", "failed", "cancelled"].includes(task.status);
}
export function AgentStatus() {
  const { data, error, refresh } = useAgentWorkspace();
  const palette = usePalette();
  if (data?.worker.running && !error) return null;
  if (!data && !error)
    return <ActivityIndicator accessibilityLabel="Loading your agent" color={palette.primary} />;
  return (
    <View
      accessibilityRole="alert"
      className={`flex-row items-center gap-3 rounded-2xl px-4 py-3 ${error ? "bg-destructive/10" : "bg-warm"}`}
    >
      <UIText
        className={`flex-1 text-sm leading-5 ${error ? "text-destructive" : "text-warm-foreground"}`}
      >
        {error
          ? `Agent updates unavailable. ${error}`
          : "Your agent's worker is offline. Saved work continues when it reconnects."}
      </UIText>
      {!!error && (
        <Pressable
          accessibilityRole="button"
          onPress={() => void refresh().catch(() => {})}
          className="rounded-full bg-card px-3.5 py-2 active:opacity-70"
        >
          <UIText className="text-sm font-medium text-foreground">Reconnect</UIText>
        </Pressable>
      )}
    </View>
  );
}
export function TaskCard({
  task,
  onOpen,
}: {
  task: AgentTask;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const { open } = useWorkspace();
  return (
    <TaskRow
      task={task}
      onPress={() => {
        onOpen?.();
        open({ type: "task", taskId: task.id });
      }}
    />
  );
}
const evidenceIcons = { web: Globe2, mail: Mail, file: FileText, user: User } as const;
export function EvidenceList({ items }: { items: Evidence[] }) {
  const { workspace, open } = useWorkspace();
  const palette = usePalette();
  const [error, setError] = useState("");
  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      {items.map((item, index) => {
        const Icon = evidenceIcons[item.kind] ?? Globe2;
        const mail =
          item.kind === "mail" ? workspace.mail.find((m) => m.id === item.id) : undefined;
        const file =
          item.kind === "file" ? workspace.files.find((f) => f.id === item.id) : undefined;
        const web = item.url && /^https?:\/\//i.test(item.url) ? item.url : undefined;
        const action = web
          ? {
              label: "Open source",
              run: () => void Linking.openURL(web).catch((e) => setError(errorText(e))),
            }
          : mail
            ? { label: "View email", run: () => open({ type: "mail", mail }) }
            : file
              ? { label: "View file", run: () => open({ type: "file", file }) }
              : undefined;
        return (
          <View
            key={item.id}
            className={`flex-row gap-3 p-3.5 ${index ? "border-t border-border" : ""}`}
          >
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-muted">
              <Icon size={15} color={palette.mutedForeground} />
            </View>
            <View className="flex-1 gap-0.5">
              <UIText numberOfLines={2} className="text-sm font-medium text-foreground">
                {item.title}
              </UIText>
              {!!item.excerpt && (
                <UIText
                  selectable
                  numberOfLines={3}
                  className="text-xs leading-5 text-muted-foreground"
                >
                  {item.excerpt}
                </UIText>
              )}
              {action && (
                <Pressable
                  accessibilityRole="button"
                  onPress={action.run}
                  hitSlop={8}
                  className="mt-1 self-start"
                >
                  <UIText className="text-sm font-medium text-primary">{action.label}</UIText>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
      {!!error && (
        <UIText accessibilityRole="alert" className="p-3.5 text-sm text-destructive">
          {error}
        </UIText>
      )}
    </View>
  );
}
function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function display(value: unknown): string {
  return typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : value === null
        ? "—"
        : JSON.stringify(value, null, 2) || "";
}
export function ArtifactCard({ artifact }: { artifact: AgentArtifact }) {
  const [expanded, setExpanded] = useState(false);
  if (artifact.kind === "finance") return <FinanceArtifact artifact={artifact} />;
  const rows = Object.entries(artifact.data);
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-3">
        <UIText className="flex-1 text-[15px] font-semibold text-foreground">
          {artifact.title}
        </UIText>
        <View className="rounded-full bg-accent px-2.5 py-1">
          <UIText className="text-xs font-medium text-primary">{statusLabel(artifact.kind)}</UIText>
        </View>
      </View>
      {!!artifact.summary && (
        <UIText selectable className="text-sm leading-5 text-muted-foreground">
          {artifact.summary}
        </UIText>
      )}
      {(expanded ? rows : rows.slice(0, 4)).map(([key, value]) => (
        <View key={key} className="gap-1.5">
          <UIText className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {key.replace(/_/g, " ")}
          </UIText>
          {Array.isArray(value) ? (
            <View className="overflow-hidden rounded-xl bg-muted">
              {value.slice(0, expanded ? 100 : 5).map((item, index) => {
                const row = record(item);
                return (
                  <View
                    key={`${key}-${display(row?.id ?? item)}`}
                    className={`px-3 py-2.5 ${index ? "border-t border-border" : ""}`}
                  >
                    <UIText selectable className="text-sm text-foreground">
                      {row
                        ? Object.entries(row)
                            .map(([name, val]) => `${name}: ${display(val)}`)
                            .join(" · ")
                        : display(item)}
                    </UIText>
                  </View>
                );
              })}
            </View>
          ) : record(value) ? (
            Object.entries(record(value) || {}).map(([name, val]) => (
              <View key={name} className="flex-row justify-between gap-3">
                <UIText className="text-sm text-muted-foreground">{name}</UIText>
                <UIText selectable className="shrink text-right text-sm text-foreground">
                  {display(val)}
                </UIText>
              </View>
            ))
          ) : (
            <UIText
              selectable
              className={`text-foreground ${typeof value === "number" ? "text-2xl font-semibold" : "text-sm"}`}
            >
              {display(value)}
            </UIText>
          )}
        </View>
      ))}
      {rows.length > 4 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded(!expanded)}
          className="self-start rounded-xl bg-muted px-3.5 py-2.5 active:opacity-70"
        >
          <UIText className="text-sm font-medium text-foreground">
            {expanded ? "Show summary" : "Explore full result"}
          </UIText>
        </Pressable>
      )}
    </View>
  );
}
function FinanceArtifact({ artifact }: { artifact: AgentArtifact }) {
  const palette = usePalette();
  const [details, setDetails] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { mutate } = useAgentWorkspace();
  const [goalTitle, setGoalTitle] = useState("");
  const [goalSaved, setGoalSaved] = useState(false);
  const [goalBusy, setGoalBusy] = useState(false);
  const [goalError, setGoalError] = useState("");
  const saveGoal = async () => {
    setGoalBusy(true);
    setGoalError("");
    try {
      await mutate("/goals", {
        title: goalTitle.trim(),
        category: "Finances",
        description: `Inspired by ${artifact.title}: ${artifact.summary}`,
        milestones: ["Choose a savings target", "Review spending each week"],
      });
      setGoalSaved(true);
    } catch (error) {
      setGoalError(errorText(error));
    } finally {
      setGoalBusy(false);
    }
  };
  const amount = (value: unknown) =>
    Number(value ?? 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const categories = Array.isArray(artifact.data.categories) ? artifact.data.categories : [];
  const transactions = Array.isArray(artifact.data.transactions) ? artifact.data.transactions : [];
  const spending = Number(artifact.data.spending) || 1;
  const period = record(artifact.data.period);
  return (
    <View className="w-full max-w-[440px] gap-3 rounded-2xl border border-border bg-card p-2.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open finance tracker: ${artifact.title}`}
        accessibilityState={{ expanded: details }}
        onPress={() => setDetails(!details)}
      >
        {/* The summary keeps its own dark gradient in both themes: it reads like a card in a wallet. */}
        <View
          style={{
            minHeight: 200,
            borderRadius: 16,
            overflow: "hidden",
            backgroundColor: "#080B10",
            padding: 20,
          }}
        >
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 142 }}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="finance" x1="0" y1="0" x2="0.5" y2="1">
                  <Stop offset="0" stopColor="#281066" />
                  <Stop offset="0.5" stopColor="#163BBF" />
                  <Stop offset="1" stopColor="#148CE8" />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#finance)" />
            </Svg>
          </View>
          <Text style={{ color: "#D4DCFC", fontSize: 11, lineHeight: 18, marginBottom: 20 }}>
            Read from your imported transactions.{"\n"}
            {String(period?.from ?? "")} — {String(period?.to ?? "")}
            {"\n"}
            {transactions.length} transactions, categorized and summarized.
          </Text>
          <View style={{ flexDirection: "row", gap: 7 }}>
            {(
              [
                ["Income", "income"],
                ["Spending", "spending"],
                ["Remaining", "saved"],
              ] as const
            ).map(([label, key]) => (
              <View
                key={key}
                style={{ flex: 1, padding: 11, borderRadius: 12, backgroundColor: "#1D2025" }}
              >
                <Text style={{ color: "#A4A7AD", fontSize: 9 }}>{label}</Text>
                <Text
                  selectable
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                  style={{
                    fontSize: 17,
                    fontWeight: "600",
                    color: key === "saved" ? "#58D3AE" : "#FFF",
                    marginTop: 5,
                  }}
                >
                  {amount(artifact.data[key])}
                </Text>
                <Text style={{ color: "#7E8289", fontSize: 8, marginTop: 4 }}>source currency</Text>
              </View>
            ))}
          </View>
        </View>
        <View className="flex-row items-center gap-3 px-2 pb-1 pt-3">
          <UIText className="text-2xl">💸</UIText>
          <View className="flex-1 gap-0.5">
            <UIText className="text-[15px] font-semibold text-foreground">Finance tracker</UIText>
            <UIText className="text-xs text-muted-foreground">
              Spending, savings, and a plan for what's next.
            </UIText>
          </View>
          <ChevronRight size={17} color={palette.mutedForeground} />
        </View>
      </Pressable>
      {details && (
        <View className="gap-4 p-2.5">
          <UIText className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Where your money went
          </UIText>
          {categories.map((category) => {
            const row = record(category);
            if (!row) return null;
            return (
              <View key={String(row.name)} className="gap-1.5">
                <View className="flex-row justify-between">
                  <UIText className="text-sm text-foreground">{String(row.name)}</UIText>
                  <UIText className="text-sm font-medium text-foreground">
                    {amount(row.amount)}
                  </UIText>
                </View>
                <View className="h-2 overflow-hidden rounded-full bg-muted">
                  <View
                    className="h-2 rounded-full bg-primary"
                    style={{ width: `${Math.min(100, (Number(row.amount) / spending) * 100)}%` }}
                  />
                </View>
              </View>
            );
          })}
          <UIText className="text-xs text-muted-foreground">
            Amounts use your source currency. This summary covers the imported dates.
          </UIText>
          {goalSaved ? (
            <UIText className="text-sm text-success">
              Your savings goal is saved in Plans → Goals.
            </UIText>
          ) : (
            <View className="gap-2">
              <UIText className="text-sm font-medium text-foreground">
                Turn this into a savings goal
              </UIText>
              <Input className="h-12 rounded-xl">
                <InputField
                  value={goalTitle}
                  onChangeText={setGoalTitle}
                  placeholder="What would you like to save for?"
                />
              </Input>
              {!!goalError && (
                <UIText accessibilityRole="alert" className="text-sm text-destructive">
                  {goalError}
                </UIText>
              )}
              <UIButton
                className="h-11 rounded-xl"
                isDisabled={goalBusy || !goalTitle.trim()}
                onPress={() => void saveGoal()}
              >
                {goalBusy && <ButtonSpinner className="text-primary-foreground" />}
                <ButtonText>Create savings goal</ButtonText>
              </UIButton>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => setExpanded(!expanded)}
            className="items-center rounded-xl bg-muted py-2.5 active:opacity-70"
          >
            <UIText className="text-sm font-medium text-foreground">
              {expanded ? "Hide transactions" : "View transactions"}
            </UIText>
          </Pressable>
          {expanded &&
            transactions.slice(0, 100).map((transaction) => {
              const row = record(transaction);
              return row ? (
                <View
                  key={String(row.id ?? display(row))}
                  className="flex-row items-center justify-between gap-3"
                >
                  <View className="flex-1">
                    <UIText className="text-sm text-foreground">{String(row.description)}</UIText>
                    <UIText className="text-xs text-muted-foreground">
                      {String(row.date)} · {String(row.category)}
                    </UIText>
                  </View>
                  <UIText className="text-sm font-medium text-foreground">
                    {amount(row.amount)}
                  </UIText>
                </View>
              ) : null;
            })}
          {expanded && transactions.length > 100 && (
            <UIText className="text-xs text-muted-foreground">
              Showing the first 100 transactions. The totals include every row.
            </UIText>
          )}
        </View>
      )}
    </View>
  );
}
const delegateKinds = [
  { id: "plan", label: "Plan" },
  { id: "document", label: "Document" },
  { id: "finance", label: "Finance" },
  { id: "agent", label: "General" },
] as const;
export function DelegateSheet({ goalId, milestoneId }: { goalId?: string; milestoneId?: string }) {
  const { workspace, open } = useWorkspace();
  const { data, delegate } = useAgentWorkspace();
  const palette = usePalette();
  const goal = data?.goals.find((item) => item.id === goalId);
  const milestone = goal?.milestones.find((item) => item.id === milestoneId);
  const submission = useRef<{ input: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [kind, setKind] = useState<AgentTask["kind"]>("plan");
  const [title] = useState(milestone?.title);
  const [prompt, setPrompt] = useState(
    milestone && goal
      ? `Help with this milestone: ${milestone.title}\nGoal: ${goal.title}\n${goal.description}`
      : "",
  );
  const [messageId, setMessageId] = useState("");
  const [csv, setCsv] = useState("");
  const [when, setWhen] = useState<ScheduleDraft>(defaultScheduleDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const timing = scheduleFromDraft(when);
      if (timing.error) throw new Error(timing.error);
      const input = {
        title,
        prompt: prompt.trim(),
        kind,
        goalId,
        milestoneId,
        input: kind === "finance" ? { csv } : kind === "document" ? { messageId } : {},
        ...(timing.schedule ? { schedule: timing.schedule } : {}),
      };
      const serialized = JSON.stringify(input);
      if (submission.current?.input !== serialized)
        submission.current = {
          input: serialized,
          id: `delegate-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        };
      const task = await delegate(input, submission.current.id);
      open({ type: "task", taskId: task.id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const mailWithPdf = workspace.mail.filter((mail) => mail.attachments.length);
  const disabled =
    Boolean(milestoneId && !milestone) ||
    !prompt.trim() ||
    (kind === "document" && !messageId) ||
    (kind === "finance" && !csv.trim());
  return (
    <Sheet title="Delegate a task">
      <View className="gap-5">
        <UIText className="text-sm leading-5 text-muted-foreground">
          Your agent saves a plan and keeps working on the server, even with the app closed.
        </UIText>
        {milestoneId && (
          <View className="rounded-2xl bg-accent p-3.5">
            <UIText className="text-sm leading-5 text-foreground">
              {milestone
                ? `${goal?.title} · ${milestone.title}. Mark this milestone complete when you're happy with the result.`
                : "This milestone is no longer available."}
            </UIText>
          </View>
        )}
        <View accessibilityRole="radiogroup" className="flex-row rounded-xl bg-muted p-1">
          {delegateKinds.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: kind === item.id }}
              onPress={() => setKind(item.id)}
              className={`flex-1 items-center rounded-lg py-2 ${kind === item.id ? "bg-card" : ""}`}
            >
              <UIText
                className={`text-sm ${kind === item.id ? "font-semibold text-foreground" : "text-muted-foreground"}`}
              >
                {item.label}
              </UIText>
            </Pressable>
          ))}
        </View>
        <View className="gap-2">
          <UIText className="text-sm font-medium text-foreground">What would you like done?</UIText>
          <Textarea className="h-[120px] rounded-xl">
            <TextareaInput
              value={prompt}
              onChangeText={setPrompt}
              placeholder={
                kind === "document"
                  ? "Fill the attached form and prepare a reply for my review"
                  : kind === "finance"
                    ? "Summarize my spending and suggest a savings plan"
                    : "Make a practical plan for my week"
              }
            />
          </Textarea>
        </View>
        {kind === "document" && (
          <View className="gap-2">
            <UIText className="text-sm font-medium text-foreground">
              Choose the email with the PDF
            </UIText>
            {mailWithPdf.length ? (
              <View className="overflow-hidden rounded-2xl border border-border bg-card">
                {mailWithPdf.map((mail, index) => (
                  <Pressable
                    key={mail.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: mail.id === messageId }}
                    onPress={() => setMessageId(mail.id)}
                    className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-muted ${index ? "border-t border-border" : ""}`}
                  >
                    <View
                      className={`h-5 w-5 items-center justify-center rounded-full border-2 ${mail.id === messageId ? "border-primary bg-primary" : "border-border"}`}
                    >
                      {mail.id === messageId && (
                        <Check size={12} color={palette.primaryForeground} />
                      )}
                    </View>
                    <View className="flex-1">
                      <UIText numberOfLines={1} className="text-sm font-medium text-foreground">
                        {mail.subject}
                      </UIText>
                      <UIText numberOfLines={1} className="text-xs text-muted-foreground">
                        {mail.sender}
                      </UIText>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : (
              <UIText className="text-sm text-muted-foreground">
                Connect Google in You → Connections, then pick a message with a PDF attachment.
              </UIText>
            )}
          </View>
        )}
        {kind === "finance" && (
          <View className="gap-2">
            <UIText className="text-sm font-medium text-foreground">Transaction CSV</UIText>
            <Textarea className="h-[120px] rounded-xl">
              <TextareaInput
                value={csv}
                onChangeText={setCsv}
                autoCapitalize="none"
                placeholder={"date,description,amount,category\n2026-09-01,Groceries,54.20,Food"}
              />
            </Textarea>
            {workspace.mode === "sample" && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setCsv(
                    "date,description,amount,category\n2026-09-01,Salary,-4200,Income\n2026-09-02,Groceries,84.50,Food\n2026-09-03,Subscription,19.99,Subscriptions\n2026-09-04,Coffee,6.50,Food",
                  )
                }
                className="self-start rounded-xl bg-muted px-3.5 py-2.5 active:opacity-70"
              >
                <UIText className="text-sm font-medium text-foreground">
                  Try example transactions
                </UIText>
              </Pressable>
            )}
            <UIText className="text-xs leading-5 text-muted-foreground">
              Positive amounts are expenses; negative amounts are income. Imported data only. No
              bank connection is implied.
            </UIText>
          </View>
        )}
        {kind === "agent" && !workspace.runtime.configured && (
          <UIText className="text-sm leading-5 text-muted-foreground">
            General tasks and plans need a configured model. Document jobs, page watches and
            spending summaries have guided workflows.
          </UIText>
        )}
        <ScheduleFields value={when} onChange={setWhen} />
        {!!error && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error}
          </UIText>
        )}
        <UIButton
          className="h-12 rounded-xl"
          isDisabled={busy || disabled}
          onPress={() => void submit()}
        >
          {busy && <ButtonSpinner className="text-primary-foreground" />}
          <ButtonText className="text-base font-semibold">
            {when.later ? "Schedule task" : "Delegate task"}
          </ButtonText>
        </UIButton>
      </View>
    </Sheet>
  );
}
export function IdeaCard({ idea }: { idea: Idea }) {
  const { mutate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [prompt, setPrompt] = useState(idea.prompt);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(action: "accept" | "dismiss") {
    setBusy(true);
    setError("");
    try {
      const result = await mutate<Idea>(`/ideas/${idea.id}`, { action, prompt });
      if (result.taskId && action === "accept") open({ type: "task", taskId: result.taskId });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="border-b border-border py-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View idea: ${idea.title}`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        className="flex-row gap-3.5 active:opacity-80"
      >
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-warm">
          <UIText className="text-[20px]">
            {/document|permission|form/i.test(idea.title)
              ? "📋"
              : /money|spend|saving/i.test(idea.title)
                ? "💸"
                : /goal|plan|training/i.test(idea.title)
                  ? "👟"
                  : /dinner|table/i.test(idea.title)
                    ? "🍽️"
                    : "💡"}
          </UIText>
        </View>
        <View className="flex-1 gap-0.5">
          <UIText className="text-[15px] font-semibold leading-5 text-foreground">
            {idea.title}
          </UIText>
          <UIText className="text-sm leading-5 text-muted-foreground">{idea.reason}</UIText>
        </View>
      </Pressable>
      {expanded && (
        <View className="mt-4 gap-4 pl-[54px]">
          <EvidenceList items={idea.evidence} />
          {editing && (
            <View className="gap-2">
              <UIText className="text-sm font-medium text-foreground">
                What should OpenKitty do?
              </UIText>
              <Textarea className="rounded-xl">
                <TextareaInput
                  accessibilityLabel="What should OpenKitty do?"
                  value={prompt}
                  onChangeText={setPrompt}
                />
              </Textarea>
            </View>
          )}
          {!!error && (
            <UIText accessibilityRole="alert" className="text-sm text-destructive">
              {error}
            </UIText>
          )}
          <View className="flex-row flex-wrap gap-2">
            <UIButton
              className="h-11 rounded-xl px-5"
              isDisabled={busy || !prompt.trim()}
              onPress={() => void act("accept")}
            >
              {busy && <ButtonSpinner className="text-primary-foreground" />}
              <ButtonText className="text-sm font-semibold">Start this</ButtonText>
            </UIButton>
            <UIButton
              variant="secondary"
              className="h-11 rounded-xl px-5"
              isDisabled={busy}
              onPress={() => setEditing(!editing)}
            >
              <ButtonText className="text-sm font-semibold">
                {editing ? "Keep edits" : "Edit"}
              </ButtonText>
            </UIButton>
            <UIButton
              variant="ghost"
              className="h-11 rounded-xl px-5"
              isDisabled={busy}
              onPress={() => void act("dismiss")}
            >
              <ButtonText className="text-sm font-semibold">Dismiss</ButtonText>
            </UIButton>
          </View>
        </View>
      )}
    </View>
  );
}
export function GoalForm({ onDone, category }: { onDone: () => void; category?: string }) {
  const { mutate } = useAgentWorkspace();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [milestones, setMilestones] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      await mutate("/goals", {
        title: title.trim(),
        category,
        description,
        milestones: milestones
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-5">
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">Your goal</UIText>
        <Input className="h-12 rounded-xl">
          <InputField
            accessibilityLabel="Your goal"
            value={title}
            onChangeText={setTitle}
            placeholder="Build a three-month emergency fund"
          />
        </Input>
      </View>
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">
          What does success look like?
        </UIText>
        <Textarea className="rounded-xl">
          <TextareaInput
            accessibilityLabel="What does success look like?"
            value={description}
            onChangeText={setDescription}
          />
        </Textarea>
      </View>
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">Milestones (one per line)</UIText>
        <Textarea className="rounded-xl">
          <TextareaInput
            accessibilityLabel="Milestones (one per line)"
            value={milestones}
            onChangeText={setMilestones}
          />
        </Textarea>
      </View>
      {!!error && (
        <UIText accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </UIText>
      )}
      <UIButton
        size="lg"
        className="h-12 rounded-xl"
        isDisabled={!title.trim() || busy}
        onPress={() => void save()}
      >
        {busy && <ButtonSpinner className="text-primary-foreground" />}
        <ButtonText className="text-base font-semibold">Create goal</ButtonText>
      </UIButton>
    </View>
  );
}
export function GoalCard({ goal, onOpenTask }: { goal: Goal; onOpenTask?: () => void }) {
  const { data, mutate, delegate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const c = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const done = goal.milestones.filter((item) => item.done).length;
  async function update(body: unknown, milestoneId?: string) {
    setBusy(true);
    setError("");
    try {
      await mutate(`/goals/${goal.id}${milestoneId ? `/milestones/${milestoneId}` : ""}`, body);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function plan() {
    setBusy(true);
    setError("");
    try {
      const task = await delegate({
        title: `Plan: ${goal.title}`,
        prompt: `Create a practical plan for this goal: ${goal.title}. ${goal.description}`,
        kind: "plan",
        goalId: goal.id,
        input: {},
      });
      onOpenTask?.();
      open({ type: "task", taskId: task.id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const progress = goal.milestones.length ? Math.round((done / goal.milestones.length) * 100) : 0;
  return (
    <View className="gap-5">
      {!!goal.description && (
        <UIText className="text-[15px] leading-6 text-muted-foreground">{goal.description}</UIText>
      )}
      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <UIText className="text-[15px] font-semibold text-foreground">
            {done} of {goal.milestones.length} milestones
          </UIText>
          <UIText
            className={`text-sm font-medium ${goal.status === "completed" ? "text-success" : "text-muted-foreground"}`}
          >
            {statusLabel(goal.status)}
          </UIText>
        </View>
        <View className="h-1.5 overflow-hidden rounded-full bg-muted">
          <View className="h-1.5 rounded-full bg-primary" style={{ width: `${progress}%` }} />
        </View>
      </View>
      {!!goal.milestones.length && (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {goal.milestones.map((milestone, index) => {
            const linked = data?.tasks.filter(
              (task) => task.goalId === goal.id && task.milestoneId === milestone.id,
            );
            return (
              <View key={milestone.id}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={milestone.title}
                  accessibilityState={{ checked: milestone.done }}
                  onPress={() => {
                    if (!busy) void update({ done: !milestone.done }, milestone.id);
                  }}
                  className="min-h-[52px] flex-row items-center gap-3 px-4 py-3 active:bg-muted"
                >
                  <View
                    className={`h-6 w-6 items-center justify-center rounded-full border-2 ${
                      milestone.done ? "border-success bg-success" : "border-border"
                    }`}
                  >
                    {milestone.done && <Check size={14} color={c.card} />}
                  </View>
                  <UIText
                    className={`flex-1 text-[15px] ${milestone.done ? "text-muted-foreground" : "text-foreground"}`}
                  >
                    {milestone.title}
                  </UIText>
                  {!milestone.done && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={goal.status !== "active"}
                      onPress={() => {
                        onOpenTask?.();
                        open({ type: "delegate", goalId: goal.id, milestoneId: milestone.id });
                      }}
                      className={`min-h-11 items-center justify-center rounded-lg px-3 active:opacity-60 ${
                        goal.status !== "active" ? "opacity-40" : ""
                      }`}
                    >
                      <UIText className="text-sm font-medium text-primary">Delegate</UIText>
                    </Pressable>
                  )}
                </Pressable>
                {!!linked?.length && (
                  <View className="gap-2 px-3 pb-3">
                    {linked.map((task) => (
                      <TaskCard key={task.id} task={task} compact onOpen={onOpenTask} />
                    ))}
                  </View>
                )}
                {index < goal.milestones.length - 1 && <View className="h-px bg-border" />}
              </View>
            );
          })}
        </View>
      )}
      {!!error && (
        <UIText accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </UIText>
      )}
      <View className="gap-2.5">
        <UIButton
          variant="secondary"
          className="h-12 rounded-xl"
          isDisabled={busy}
          onPress={() => void update({ status: goal.status === "active" ? "paused" : "active" })}
        >
          {busy && <ButtonSpinner className="text-foreground" />}
          <ButtonText className="text-[15px] font-semibold">
            {goal.status === "active" ? "Pause" : "Resume"}
          </ButtonText>
        </UIButton>
        {goal.status !== "completed" && (
          <UIButton
            variant="secondary"
            className="h-12 rounded-xl"
            isDisabled={busy}
            onPress={() => void update({ status: "completed" })}
          >
            {busy && <ButtonSpinner className="text-foreground" />}
            <ButtonText className="text-[15px] font-semibold">Complete goal</ButtonText>
          </UIButton>
        )}
        <UIButton className="h-12 rounded-xl" isDisabled={busy} onPress={() => void plan()}>
          {busy && <ButtonSpinner className="text-primary-foreground" />}
          <ButtonText className="text-[15px] font-semibold">Plan next steps</ButtonText>
        </UIButton>
      </View>
      {data?.tasks
        .filter(
          (task) =>
            task.goalId === goal.id &&
            (!task.milestoneId || !goal.milestones.some((m) => m.id === task.milestoneId)),
        )
        .map((task) => (
          <TaskCard key={task.id} task={task} compact onOpen={onOpenTask} />
        ))}
    </View>
  );
}
export function MonitorForm({ onDone }: { onDone: () => void }) {
  const { workspace } = useWorkspace();
  const { mutate } = useAgentWorkspace();
  const c = usePalette();
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [condition, setCondition] = useState<Monitor["condition"]>("change");
  const [value, setValue] = useState("");
  const [interval, setInterval] = useState("15");
  const [sample, setSample] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError("");
    try {
      const minutes = Number(interval);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080)
        throw new Error("Use a check interval from 1 to 10080 minutes.");
      if (!sample && !/^https?:\/\//i.test(url.trim()))
        throw new Error("Enter an http or https address for a public page.");
      await mutate("/monitors", {
        title: title.trim(),
        url: sample ? "sample://availability" : url.trim(),
        condition,
        value,
        intervalMinutes: minutes,
      });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-5">
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">What are you watching?</UIText>
        <Input className="h-12 rounded-xl">
          <InputField
            accessibilityLabel="What are you watching?"
            value={title}
            onChangeText={setTitle}
            placeholder="A table at my favorite restaurant"
          />
        </Input>
      </View>
      {workspace.mode === "sample" && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="Try the built-in availability page"
          accessibilityState={{ checked: sample }}
          onPress={() => setSample(!sample)}
          className="min-h-11 flex-row items-center gap-3"
        >
          <View
            className={`h-6 w-6 items-center justify-center rounded-md border-2 ${
              sample ? "border-primary bg-primary" : "border-border"
            }`}
          >
            {sample && <Check size={14} color={c.primaryForeground} />}
          </View>
          <UIText className="flex-1 text-[15px] text-foreground">
            Try the built-in availability page
          </UIText>
        </Pressable>
      )}
      {!sample && (
        <View className="gap-2">
          <UIText className="text-sm font-medium text-foreground">Public page URL</UIText>
          <Input className="h-12 rounded-xl">
            <InputField
              accessibilityLabel="Public page URL"
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              placeholder="https://example.com/product"
            />
          </Input>
        </View>
      )}
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">Notify me when</UIText>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Notify me when"
          className="flex-row rounded-xl bg-muted p-1"
        >
          {(["change", "contains", "price_below"] as const).map((item) => (
            <Pressable
              key={item}
              accessibilityRole="radio"
              accessibilityState={{ checked: condition === item }}
              onPress={() => setCondition(item)}
              className={`h-11 flex-1 items-center justify-center rounded-lg ${
                condition === item ? "bg-card" : ""
              }`}
            >
              <UIText
                className={`text-sm ${condition === item ? "font-semibold text-foreground" : "text-muted-foreground"}`}
              >
                {item === "change"
                  ? "Page changes"
                  : item === "contains"
                    ? "Text appears"
                    : "Price drops below"}
              </UIText>
            </Pressable>
          ))}
        </View>
      </View>
      {condition !== "change" && (
        <View className="gap-2">
          <UIText className="text-sm font-medium text-foreground">
            {condition === "contains" ? "Text to look for" : "Target price"}
          </UIText>
          <Input className="h-12 rounded-xl">
            <InputField
              accessibilityLabel={condition === "contains" ? "Text to look for" : "Target price"}
              value={value}
              onChangeText={setValue}
            />
          </Input>
        </View>
      )}
      <View className="gap-2">
        <UIText className="text-sm font-medium text-foreground">Check every (minutes)</UIText>
        <Input className="h-12 rounded-xl">
          <InputField
            accessibilityLabel="Check every (minutes)"
            value={interval}
            onChangeText={setInterval}
            keyboardType="number-pad"
          />
        </Input>
      </View>
      <UIText className="text-sm leading-5 text-muted-foreground">
        {sample
          ? "Changes to this built-in page stay in your workspace."
          : "OpenKitty checks this public page on the server and saves meaningful changes in Notifications."}
      </UIText>
      {!!error && (
        <UIText accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </UIText>
      )}
      <UIButton
        size="lg"
        className="h-12 rounded-xl"
        isDisabled={
          !title.trim() ||
          (!sample && !url.trim()) ||
          (condition !== "change" && !value.trim()) ||
          busy
        }
        onPress={() => void save()}
      >
        {busy && <ButtonSpinner className="text-primary-foreground" />}
        <ButtonText className="text-base font-semibold">Start tracking</ButtonText>
      </UIButton>
    </View>
  );
}
export function MonitorCard({
  monitor,
  onOpenTask,
}: {
  monitor: Monitor;
  onOpenTask?: () => void;
}) {
  const { mutate } = useAgentWorkspace();
  const { open } = useWorkspace();
  const c = usePalette();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(action: string) {
    setBusy(true);
    setError("");
    try {
      await mutate(`/monitors/${monitor.id}/control`, { action });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function changeSample() {
    setBusy(true);
    setError("");
    try {
      await mutate("/sample-page", {
        text: `Availability: a table is available. Updated ${new Date().toISOString()}`,
      });
      await mutate(`/monitors/${monitor.id}/control`, { action: "check" });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-5">
      <View className="gap-3 rounded-2xl border border-border bg-card p-4">
        <View className="flex-row items-center gap-2">
          <View
            className={`h-2 w-2 rounded-full ${
              monitor.status === "active"
                ? "bg-success"
                : monitor.status === "paused"
                  ? "bg-warning"
                  : "bg-muted-foreground"
            }`}
          />
          <UIText className="text-sm font-semibold text-foreground">
            {statusLabel(monitor.status)}
          </UIText>
        </View>
        <UIText selectable className="text-sm text-muted-foreground">
          {monitor.url.startsWith("sample:") ? "Built-in availability page" : monitor.url}
        </UIText>
        <UIText className="text-[15px] text-foreground">
          {monitor.condition === "change"
            ? "Watch for a page change"
            : monitor.condition === "contains"
              ? `Watch for “${monitor.value}”`
              : `Price below ${monitor.value}`}
        </UIText>
        <UIText className="text-sm text-muted-foreground">
          {everyLabel(monitor.intervalMinutes).replace(/^e/, "E")} ·{" "}
          {plural(monitor.checks, "check")}
        </UIText>
        <UIText className="text-sm text-muted-foreground">
          Last check: {stamp(monitor.lastCheckedAt)}
          {monitor.status === "active" ? `\nNext check: ${stamp(monitor.nextCheckAt)}` : ""}
        </UIText>
        {!!monitor.lastValue && (
          <View className="rounded-xl bg-muted p-3">
            <UIText
              selectable
              numberOfLines={5}
              className="text-sm leading-5 text-muted-foreground"
            >
              {monitor.lastValue}
            </UIText>
          </View>
        )}
      </View>
      {!!(error || monitor.error) && (
        <UIText accessibilityRole="alert" className="text-sm text-destructive">
          {error || monitor.error}
        </UIText>
      )}
      {monitor.status !== "stopped" && (
        <View className="gap-2.5">
          <UIButton className="h-12 rounded-xl" isDisabled={busy} onPress={() => void act("check")}>
            {busy && <ButtonSpinner className="text-primary-foreground" />}
            <ButtonText className="text-[15px] font-semibold">Check now</ButtonText>
          </UIButton>
          <UIButton
            variant="secondary"
            className="h-12 rounded-xl"
            isDisabled={busy}
            onPress={() => void act(monitor.status === "active" ? "pause" : "resume")}
          >
            {busy && <ButtonSpinner className="text-foreground" />}
            <ButtonText className="text-[15px] font-semibold">
              {monitor.status === "active" ? "Pause" : "Resume"}
            </ButtonText>
          </UIButton>
          <UIButton
            variant="outline"
            className="h-12 rounded-xl border-destructive"
            isDisabled={busy}
            onPress={() => void act("stop")}
          >
            {busy && <ButtonSpinner className="text-destructive" />}
            <ButtonText className="text-[15px] font-semibold text-destructive">
              Stop tracking
            </ButtonText>
          </UIButton>
        </View>
      )}
      {monitor.url.startsWith("sample:") && monitor.status !== "stopped" && (
        <UIButton
          variant="secondary"
          className="h-11 self-start rounded-xl px-5"
          isDisabled={busy}
          onPress={() => void changeSample()}
        >
          <ButtonText className="text-sm font-semibold">Change availability</ButtonText>
        </UIButton>
      )}
      <UIButton
        variant="link"
        className="h-11 self-start px-1"
        onPress={() => {
          onOpenTask?.();
          open({ type: "task", taskId: monitor.taskId });
        }}
      >
        <ButtonText className="text-[15px] font-semibold">View task</ButtonText>
        <ArrowRight size={15} color={c.primary} />
      </UIButton>
    </View>
  );
}

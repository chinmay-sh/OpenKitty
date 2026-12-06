import { Stack, useLocalSearchParams } from "expo-router";
import {
  CheckCircle2,
  Circle,
  FileText,
  Globe2,
  Hand,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  X,
} from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, TextInput, View } from "react-native";
import { Page } from "@/components/app/page";
import { TaskRow } from "@/components/app/tasks/task-row";
import { Text } from "@/components/ui/text";
import { ArtifactCard, EvidenceList, statusLabel } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { LoginRequestsList } from "@/src/logins";
import { relativeDate } from "@/src/relative-date";
import { usePalette } from "@/src/theme/palette";
import { CheckRow, resultSummary } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";
import type { Artifact, BrowserSession } from "../../../../packages/domain/src";
import type { AgentArtifact, AgentTask, RunEvent } from "../../../../packages/domain/src/agent";

type Detail = {
  task: AgentTask;
  events: RunEvent[];
  artifacts: AgentArtifact[];
  files: Artifact[];
  browsers: BrowserSession[];
};
const active = (task: AgentTask) => !["succeeded", "failed", "cancelled"].includes(task.status);
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One task: what it was asked, where it stands, what it needs from you, and what it produced. */
export default function TaskScreen() {
  const { id: taskId } = useLocalSearchParams<{ id: string }>();
  const { api, workspace, open, refresh: refreshWorkspace } = useWorkspace();
  const { data, mutate } = useAgentWorkspace();
  const c = usePalette();
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [fieldJson, setFieldJson] = useState("");
  const [showFieldJson, setShowFieldJson] = useState(false);
  const [fields, setFields] = useState<Record<string, string | boolean>>({});
  const task = data?.tasks.find((item) => item.id === taskId) || detail?.task;
  const milestone = data?.goals
    .find((goal) => goal.id === task?.goalId)
    ?.milestones.find((item) => item.id === task?.milestoneId);
  useEffect(() => {
    let live = true;
    void api
      .request<Detail>(`/api/agent/tasks/${taskId}`)
      .then((result) => {
        if (live) {
          setDetail(result);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [api, taskId, task?.updatedAt]);
  async function act(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await mutate(`/tasks/${taskId}/${path}`, body);
      if (path === "input") {
        setAnswer("");
        setFields({});
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function submitInput() {
    try {
      let parsed: Record<string, string | boolean> = fields;
      if (fieldJson.trim()) {
        const raw: unknown = JSON.parse(fieldJson);
        if (
          !raw ||
          typeof raw !== "object" ||
          Array.isArray(raw) ||
          Object.values(raw).some(
            (value) => typeof value !== "string" && typeof value !== "boolean",
          )
        )
          throw new Error("Form fields must be a JSON object with text or true/false values.");
        parsed = raw as Record<string, string | boolean>;
      }
      await act("input", {
        answer: answer.trim() || "Provided the requested fields.",
        fields: parsed,
      });
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function review() {
    setBusy(true);
    setError("");
    try {
      await refreshWorkspace();
      const snapshot = await api.request<typeof workspace>("/api/workspace");
      const action = snapshot.actions.find((item) => item.id === task?.actionId);
      if (!action) throw new Error("This review is not available yet. Refresh and try again.");
      open({ type: "review", action });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const missing = Array.isArray(task?.state.missingFields) ? task.state.missingFields : [];
  const fieldNames = missing
    .map((field) =>
      typeof field === "string"
        ? field
        : typeof field === "object" && field && "name" in field
          ? String(field.name)
          : "",
    )
    .filter(Boolean);
  const isCheckbox = (name: string) =>
    missing.some((f) => typeof f === "object" && f && f.name === name && f.type === "checkbox");
  const artifacts = data?.artifacts.filter((a) => a.taskId === taskId) || detail?.artifacts || [];
  return (
    <Page>
      <Stack.Screen options={{ title: task?.title || "Task" }} />
      <LoginRequestsList taskId={taskId} />
      {!task ? (
        <View className="items-center gap-3 py-16">
          {error ? (
            <Text className="text-center text-sm text-destructive">{error}</Text>
          ) : (
            <ActivityIndicator color={c.primary} />
          )}
        </View>
      ) : (
        <View className="gap-5">
          <TaskRow task={task} onPress={() => {}} />
          <Text selectable className="text-base leading-6 text-foreground">
            {task.prompt}
          </Text>
          {task.milestoneId && data && (
            <Text className="text-sm text-muted-foreground">
              {milestone?.title
                ? `Milestone: ${milestone.title}. Completion is tracked manually in Goals.`
                : "The linked milestone is no longer available. This task and its results are still accessible."}
            </Text>
          )}

          <View className="flex-row flex-wrap gap-2">
            {["queued", "running", "scheduled", "waiting_input", "waiting_approval"].includes(
              task.status,
            ) && (
              <Chip
                icon={<Pause size={15} color={c.foreground} />}
                label="Pause"
                disabled={busy}
                onPress={() => void act("control", { action: "pause" })}
              />
            )}
            {task.status === "paused" && (
              <Chip
                icon={<Play size={15} color={c.foreground} />}
                label="Resume"
                disabled={busy}
                onPress={() => void act("control", { action: "resume" })}
              />
            )}
            {task.status === "failed" && (
              <Chip
                icon={<RefreshCw size={15} color={c.foreground} />}
                label="Retry task"
                disabled={busy}
                onPress={() => void act("control", { action: "retry" })}
              />
            )}
            {active(task) && (
              <Chip
                icon={<X size={15} color={c.destructive} />}
                label="Cancel task"
                danger
                disabled={busy}
                onPress={() => void act("control", { action: "cancel" })}
              />
            )}
          </View>

          {!!error && (
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {error}
            </Text>
          )}

          {task.status === "waiting_approval" && (
            <View className="gap-3 rounded-2xl bg-warm p-4">
              <View className="flex-row items-center gap-2">
                <Hand size={18} color={c.warmForeground} />
                <Text className="text-[15px] font-semibold text-foreground">
                  Ready for your review
                </Text>
              </View>
              <Text className="text-sm text-muted-foreground">
                Review the exact action and account before it proceeds.
              </Text>
              <PrimaryButton label="Review action" busy={busy} onPress={() => void review()} />
            </View>
          )}

          {task.status === "waiting_input" && (
            <View className="gap-3 rounded-2xl border border-primary/20 bg-accent p-4">
              <Text className="text-[15px] font-semibold text-foreground">
                {task.question || "A detail from you will help"}
              </Text>
              {fieldNames.map((name) =>
                isCheckbox(name) ? (
                  <CheckRow
                    key={name}
                    label={name.replace(/_/g, " ")}
                    checked={Boolean(fields[name])}
                    onPress={() => setFields((current) => ({ ...current, [name]: !current[name] }))}
                  />
                ) : (
                  <LabeledInput
                    key={name}
                    label={name.replace(/_/g, " ")}
                    value={String(fields[name] ?? "")}
                    onChangeText={(value) =>
                      setFields((current) => ({ ...current, [name]: value }))
                    }
                  />
                ),
              )}
              {!fieldNames.length && (
                <LabeledInput
                  label="Your answer"
                  value={answer}
                  onChangeText={setAnswer}
                  multiline
                  placeholder="Add the missing details…"
                />
              )}
              {task.kind === "document" && !fieldNames.length && (
                <>
                  <Chip
                    label={showFieldJson ? "Hide form field values" : "Form field values"}
                    onPress={() => setShowFieldJson(!showFieldJson)}
                  />
                  {showFieldJson && (
                    <LabeledInput
                      label="Fields (JSON: field name to value)"
                      value={fieldJson}
                      onChangeText={setFieldJson}
                      multiline
                      placeholder={'{"full_name":"Your name","consent":true}'}
                    />
                  )}
                </>
              )}
              <PrimaryButton
                label="Continue task"
                busy={busy}
                disabled={!answer.trim() && !Object.keys(fields).length && !fieldJson.trim()}
                onPress={() => void submitInput()}
              />
            </View>
          )}

          {!!task.plan.length && (
            <Section title="Plan">
              <View className="rounded-2xl border border-border bg-card p-4">
                {task.plan.map((step, index) => {
                  const Icon =
                    step.status === "succeeded"
                      ? CheckCircle2
                      : step.status === "running"
                        ? Loader2
                        : Circle;
                  const tint =
                    step.status === "succeeded"
                      ? "#16A34A"
                      : step.status === "running"
                        ? c.primary
                        : step.status === "failed"
                          ? c.destructive
                          : c.mutedForeground;
                  return (
                    <View key={step.id} className={`flex-row gap-3 ${index ? "mt-3" : ""}`}>
                      <Icon size={18} color={tint} />
                      <View className="flex-1 gap-0.5">
                        <Text
                          className={`text-[15px] ${step.status === "succeeded" ? "text-muted-foreground" : "text-foreground"}`}
                        >
                          {step.title}
                        </Text>
                        {(step.detail || step.status === "failed" || step.status === "waiting") && (
                          <Text className="text-xs text-muted-foreground">
                            {statusLabel(step.status)}
                            {step.detail ? ` · ${step.detail}` : ""}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </Section>
          )}

          {!!task.result && (
            <Section title="Result">
              <View className="rounded-2xl border border-success/30 bg-success/10 p-4">
                <Text selectable className="text-[15px] leading-6 text-foreground">
                  {resultSummary(task.result)}
                </Text>
              </View>
            </Section>
          )}
          {!!task.error && (
            <View
              accessibilityRole="alert"
              className="rounded-2xl border border-destructive/25 bg-destructive/5 p-4"
            >
              <Text className="text-sm leading-5 text-destructive">{task.error}</Text>
            </View>
          )}

          {!!detail?.browsers?.length && (
            <Section title="Browser">
              {detail.browsers.map((browser) => (
                <View
                  key={browser.id}
                  className="gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <View className="flex-row items-center gap-3 px-1">
                    <Globe2 size={18} color={c.primary} />
                    <View className="flex-1">
                      <Text numberOfLines={1} className="text-[15px] font-medium text-foreground">
                        {browser.title || "Agent browser"}
                      </Text>
                      <Text numberOfLines={1} className="text-xs text-muted-foreground">
                        {browser.url}
                      </Text>
                    </View>
                  </View>
                  {browser.status === "active" && browser.previewUrl && (
                    <Image
                      accessibilityLabel="Agent browser preview"
                      source={{ uri: api.url(browser.previewUrl) }}
                      className="w-full rounded-xl bg-muted"
                      style={{ aspectRatio: 1.6 }}
                    />
                  )}
                  <PrimaryButton
                    label={
                      ["running", "scheduled", "queued"].includes(task.status)
                        ? "Pause and open browser"
                        : "Open browser"
                    }
                    busy={busy}
                    onPress={() => {
                      setBusy(true);
                      void (async () => {
                        try {
                          if (["running", "scheduled", "queued"].includes(task.status))
                            await mutate(`/tasks/${taskId}/control`, { action: "pause" });
                          open({ type: "browser", browser });
                        } catch (e) {
                          setError(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      })();
                    }}
                  />
                </View>
              ))}
            </Section>
          )}

          {(!!detail?.files?.length || artifacts.length > 0) && (
            <Section title="Made by this task">
              {detail?.files?.map((file) => (
                <Pressable
                  key={file.id}
                  accessibilityRole="button"
                  onPress={() => open({ type: "file", file })}
                  className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
                >
                  <FileText size={18} color={c.primary} />
                  <View className="flex-1">
                    <Text numberOfLines={1} className="text-[15px] font-medium text-foreground">
                      {file.name}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      {file.pageCount} pages · PDF
                    </Text>
                  </View>
                </Pressable>
              ))}
              {artifacts.map((artifact) => (
                <ArtifactCard key={artifact.id} artifact={artifact} />
              ))}
            </Section>
          )}

          {!!task.evidence.length && (
            <Section title="Sources">
              <EvidenceList items={task.evidence} />
            </Section>
          )}

          <Section title="Timeline">
            {detail?.events.length ? (
              <View className="gap-4 pl-1">
                {detail.events.map((event) => (
                  <View key={event.id} className="flex-row gap-3">
                    <View className="items-center">
                      <View className="mt-1.5 h-2 w-2 rounded-full bg-primary" />
                      <View className="mt-1 w-px flex-1 bg-border" />
                    </View>
                    <View className="flex-1 gap-0.5 pb-1">
                      <Text className="text-xs text-muted-foreground">
                        {relativeDate(event.date)} · {statusLabel(event.kind)}
                      </Text>
                      <Text className="text-[15px] text-foreground">{event.title}</Text>
                      {!!event.detail && (
                        <Text selectable className="text-sm leading-5 text-muted-foreground">
                          {event.detail}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Text className="text-sm text-muted-foreground">
                The worker will record each step here.
              </Text>
            )}
          </Section>
        </View>
      )}
    </Page>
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

function Chip({
  label,
  icon,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 self-start rounded-full px-3.5 py-2 ${
        danger ? "bg-destructive/10" : "bg-muted"
      } ${disabled ? "opacity-50" : "active:opacity-70"}`}
    >
      {icon}
      <Text className={`text-sm font-medium ${danger ? "text-destructive" : "text-foreground"}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function PrimaryButton({
  label,
  onPress,
  busy,
  disabled,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-xl bg-primary py-3 ${
        busy || disabled ? "opacity-50" : "active:opacity-80"
      }`}
    >
      {busy && <ActivityIndicator size="small" color={c.primaryForeground} />}
      <Text className="text-sm font-semibold text-primary-foreground">{label}</Text>
    </Pressable>
  );
}

function LabeledInput({
  label,
  value,
  onChangeText,
  multiline,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  const c = usePalette();
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium capitalize text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={c.mutedForeground}
        autoCapitalize="none"
        className="rounded-xl border border-input bg-card px-3.5 py-3 text-[15px] text-foreground"
        style={multiline ? { minHeight: 96, textAlignVertical: "top" } : undefined}
      />
    </View>
  );
}

import { Check, ExternalLink } from "lucide-react-native";
import { createContext, useContext, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import type { JevOption, JevPanel } from "../../../packages/domain/src/jev";
import {
  choiceAvailability,
  parseJevResult,
  retryChoiceAvailable,
  selectionText,
} from "./jev-actions";

type JevInteraction = {
  threadId: string | null;
  busy: boolean;
  latestPanelId: string | null;
  latestUserText: string | null;
  send: (text: string) => Promise<void>;
  retry: (text: string) => Promise<void>;
  canRetry: boolean;
  confirmedSelection: (panelId: string) => string | null;
};

export const JevInteractionContext = createContext<JevInteraction>({
  threadId: null,
  busy: true,
  latestPanelId: null,
  latestUserText: null,
  canRetry: false,
  confirmedSelection: () => null,
  send: async () => {
    throw new Error("Open an active conversation to choose an option.");
  },
  retry: async () => {
    throw new Error("Open an active conversation to retry a choice.");
  },
});

function SourceLink({ title, url }: { title: string; url: string }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Source: ${title}`}
      onPress={() => void Linking.openURL(url)}
      className="min-h-11 flex-row items-center gap-1 self-start active:opacity-70"
    >
      <Text className="text-xs text-primary underline">{title}</Text>
      <ExternalLink size={12} color={c.primary} />
    </Pressable>
  );
}

function ChoiceButton({
  panel,
  option,
  disabled,
  pending,
  selected,
  position,
  onChoose,
}: {
  panel: JevPanel;
  option: JevOption;
  disabled: boolean;
  pending: boolean;
  selected: boolean;
  position: number;
  onChoose: (optionId: string) => void;
}) {
  const c = usePalette();
  const off = disabled || pending;
  if (panel.type === "comparison") {
    const caption = /exhibit/i.test(panel.title) ? "Choose this exhibit" : "Choose this option";
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${caption}: ${option.label} (option ${position})`}
        accessibilityState={{ disabled: off, busy: pending, selected }}
        disabled={off}
        onPress={() => onChoose(option.id)}
        className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-primary py-3 active:opacity-80 ${off ? "opacity-50" : ""}`}
      >
        {pending ? (
          <ActivityIndicator size="small" color={c.primaryForeground} />
        ) : selected ? (
          <Check size={15} color={c.primaryForeground} />
        ) : null}
        <Text className="text-sm font-semibold text-primary-foreground">{caption}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: pending, selected }}
      disabled={off}
      onPress={() => onChoose(option.id)}
      className={`min-h-11 flex-row items-center gap-2 rounded-xl border px-4 py-3 active:opacity-80 ${selected ? "border-primary bg-accent" : "border-border bg-card"} ${off && !selected ? "opacity-50" : ""}`}
    >
      {pending ? (
        <ActivityIndicator size="small" color={c.primary} />
      ) : selected ? (
        <Check size={15} color={c.primary} />
      ) : null}
      <Text className="text-sm font-medium text-foreground">{option.label}</Text>
    </Pressable>
  );
}

function Alert({ error }: { error: string }) {
  return (
    <View accessibilityRole="alert" className="p-3.5">
      <Text className="text-sm leading-5 text-destructive">{error}</Text>
    </View>
  );
}

export function JevToolCard({ result, loading }: { result: unknown; loading: boolean }) {
  const c = usePalette();
  const interaction = useContext(JevInteractionContext);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [failedOptionId, setFailedOptionId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const pendingRef = useRef(false);
  if (loading) {
    return (
      <View className="flex-row items-center gap-2.5 p-3.5">
        <ActivityIndicator size="small" color={c.primary} />
        <Text className="text-sm text-muted-foreground">Preparing choices…</Text>
      </View>
    );
  }

  const parsed = parseJevResult(result);
  if (!parsed) return <Alert error="The choices could not be displayed. Please retry." />;
  if (parsed.error) return <Alert error={parsed.error} />;
  const panel = parsed.panel;
  if (!panel) return null;

  const availability = choiceAvailability(
    panel,
    interaction.threadId || "",
    interaction.latestPanelId,
    interaction.busy,
    submittingId !== null ||
      confirmedId !== null ||
      interaction.confirmedSelection(panel.id) !== null,
  );
  const stale = availability === "wrong-thread" || availability === "stale";
  const selectedId = panel.selectedId || confirmedId || interaction.confirmedSelection(panel.id);
  const preferredOption = panel.preferredId
    ? panel.options.find((option) => option.id === panel.preferredId)
    : undefined;
  const disabled = availability !== "ready";

  async function choose(optionId: string, retrying = false) {
    const priorConfirmedId =
      panel?.selectedId || confirmedId || (panel && interaction.confirmedSelection(panel.id));
    if (
      !panel ||
      pendingRef.current ||
      priorConfirmedId ||
      (retrying
        ? !retryChoiceAvailable(
            panel,
            interaction.threadId || "",
            interaction.latestPanelId,
            failedOptionId,
            interaction.latestUserText,
            !!priorConfirmedId,
            !interaction.canRetry,
          ) || optionId !== failedOptionId
        : choiceAvailability(
            panel,
            interaction.threadId || "",
            interaction.latestPanelId,
            interaction.busy,
            false,
          ) !== "ready")
    )
      return;
    pendingRef.current = true;
    setSubmittingId(optionId);
    setSubmitError("");
    try {
      await (retrying ? interaction.retry : interaction.send)(selectionText(panel, optionId));
      setConfirmedId(optionId);
      setFailedOptionId(null);
    } catch (error) {
      setFailedOptionId(optionId);
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      pendingRef.current = false;
      setSubmittingId(null);
    }
  }

  return (
    <View className="w-full max-w-[440px] gap-3 rounded-2xl border border-border bg-card p-3.5">
      <View className="gap-1">
        <Text className="text-[15px] font-semibold text-foreground">{panel.title}</Text>
        {panel.mode === "sample" && (
          <Text className="text-xs text-muted-foreground">Sample · scripted decisions</Text>
        )}
        {panel.mode === "live" && (
          <Text className="text-xs text-muted-foreground">Live Jev · model decisions</Text>
        )}
        {preferredOption && !selectedId && (
          <Text className="text-xs text-muted-foreground">
            Previous preference: {preferredOption.label}
          </Text>
        )}
        {stale && <Text className="text-xs text-muted-foreground">Earlier choices</Text>}
        {selectedId && <Text className="text-xs text-success">Choice submitted</Text>}
      </View>
      {panel.type === "clarification" ? (
        <View className="flex-row flex-wrap gap-2">
          {panel.options.map((option, index) => (
            <ChoiceButton
              key={option.id}
              panel={panel}
              option={option}
              disabled={disabled}
              pending={submittingId === option.id}
              selected={selectedId === option.id}
              position={index + 1}
              onChoose={(id) => void choose(id)}
            />
          ))}
        </View>
      ) : (
        <View className="gap-2.5">
          {panel.options.map((option, index) => (
            <View
              key={option.id}
              className={`gap-2.5 rounded-xl border p-3.5 ${selectedId === option.id ? "border-primary bg-accent" : "border-border bg-muted"}`}
            >
              <Text className="text-sm font-semibold text-foreground">{option.label}</Text>
              {!!option.details.length && (
                <Text className="text-sm leading-5 text-muted-foreground">
                  {option.details.map((detail) => `• ${detail}`).join("\n")}
                </Text>
              )}
              {!!option.sources.length && (
                <View>
                  {option.sources.map((source) => (
                    <SourceLink key={`${option.id}-${source.url}`} {...source} />
                  ))}
                </View>
              )}
              <ChoiceButton
                panel={panel}
                option={option}
                disabled={disabled}
                pending={submittingId === option.id}
                selected={selectedId === option.id}
                position={index + 1}
                onChoose={(id) => void choose(id)}
              />
            </View>
          ))}
        </View>
      )}
      {submitError ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{submitError}</Text>
        </View>
      ) : null}
      {failedOptionId && !selectedId && (
        <Pressable
          accessibilityRole="button"
          disabled={
            !retryChoiceAvailable(
              panel,
              interaction.threadId || "",
              interaction.latestPanelId,
              failedOptionId,
              interaction.latestUserText,
              false,
              !interaction.canRetry || submittingId !== null,
            )
          }
          onPress={() => void choose(failedOptionId, true)}
          className="min-h-11 items-center justify-center rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
        >
          <Text className="text-sm font-medium text-foreground">Retry choice</Text>
        </Pressable>
      )}
    </View>
  );
}

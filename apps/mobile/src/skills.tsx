import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { relativeDate } from "./ui";
import { useWorkspace } from "./workspace";

type Skill = {
  id: string;
  name: string;
  description: string;
  source: string;
  enabled: boolean;
  fileCount: number;
  updatedAt: string;
};

/** Skills the agent can load: imported from GitHub here or in chat, or saved by the agent. */
export function SkillsSection() {
  const { api } = useWorkspace();
  const [skills, setSkills] = useState<Skill[]>();
  const [url, setUrl] = useState("");
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string>();
  const [confirming, setConfirming] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const load = () =>
    api
      .request<{ skills: Skill[] }>("/api/skills")
      .then((result) => setSkills(result.skills))
      .catch(fail);
  useEffect(() => void load(), [api]);
  async function importSkills() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const wanted = names
        .split(/[,\s]+/)
        .map((name) => name.trim())
        .filter(Boolean);
      const result = await api.request<{ imported: Skill[]; skipped: string[] }>(
        "/api/skills/import",
        { url: url.trim(), ...(wanted.length ? { names: wanted } : {}) },
      );
      setNotice(
        `Imported ${result.imported.map((skill) => skill.name).join(", ")}` +
          (result.skipped.length ? `. Skipped: ${result.skipped.join(", ")}` : ""),
      );
      setUrl("");
      setNames("");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(skill: Skill) {
    setBusyId(skill.id);
    setError("");
    try {
      const updated = await api.request<Skill>(
        `/api/skills/${skill.id}`,
        { enabled: !skill.enabled },
        "PATCH",
      );
      setSkills((items) =>
        items?.map((item) => (item.id === skill.id ? { ...item, enabled: updated.enabled } : item)),
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(undefined);
    }
  }
  async function remove(skill: Skill) {
    setBusyId(skill.id);
    setError("");
    try {
      await api.request(`/api/skills/${skill.id}`, undefined, "DELETE");
      setSkills((items) => items?.filter((item) => item.id !== skill.id));
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(undefined);
    }
  }
  const confirmingSkill = confirming ? skills?.find((item) => item.id === confirming) : undefined;
  return (
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Skills are folders of instructions and scripts (a SKILL.md) your agent loads when a job
        needs them. Scripts run on the agent computer. You can also ask in chat, e.g. “Import the
        pdf skill from https://github.com/…”.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {!!notice && <Text className="text-[13px] text-success">{notice}</Text>}
      {!skills ? (
        <Spinner className="py-3 text-muted-foreground" />
      ) : !skills.length ? (
        <Text className="text-sm text-muted-foreground">No skills yet.</Text>
      ) : (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {skills.map((skill, index) => (
            <View key={skill.id}>
              <View className="flex-row items-center gap-3 px-3.5 py-3">
                <View className="flex-1 gap-1">
                  <Text numberOfLines={1} className="text-[16px] font-medium text-foreground">
                    {skill.name}
                  </Text>
                  <Text numberOfLines={3} className="text-[13px] text-muted-foreground">
                    {skill.description}
                  </Text>
                  <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
                    {skill.source.replace(/^https:\/\/github\.com\//, "GitHub: ")} ·{" "}
                    {skill.fileCount} file{skill.fileCount === 1 ? "" : "s"} · Updated{" "}
                    {relativeDate(skill.updatedAt)}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={`Enable ${skill.name}`}
                  value={skill.enabled}
                  disabled={busyId === skill.id}
                  onValueChange={() => void toggle(skill)}
                />
              </View>
              <View className="px-3.5 pb-3">
                <Button
                  size="sm"
                  variant="destructive"
                  className="self-start"
                  onPress={() => setConfirming(skill.id)}
                  isDisabled={busyId === skill.id}
                >
                  {busyId === skill.id && <ButtonSpinner className="text-white" />}
                  <ButtonText>Remove</ButtonText>
                </Button>
              </View>
              {index < skills.length - 1 && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      )}
      <View className="gap-4 rounded-2xl border border-border bg-card p-4">
        <Text className="text-base font-semibold text-foreground">Import from GitHub</Text>
        <Field label="Repository or folder link">
          <Input className="h-12 rounded-xl">
            <InputField
              value={url}
              onChangeText={setUrl}
              placeholder="https://github.com/owner/repo"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          </Input>
        </Field>
        <Field label="Only these skills (optional)">
          <Input className="h-12 rounded-xl">
            <InputField
              value={names}
              onChangeText={setNames}
              placeholder="pdf, docx"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Input>
        </Field>
        <Button
          size="lg"
          className="h-12 rounded-xl self-start"
          onPress={() => void importSkills()}
          isDisabled={busy || !url.trim()}
        >
          {busy && <ButtonSpinner className="text-primary-foreground" />}
          <ButtonText>Import skills</ButtonText>
        </Button>
      </View>
      <ConfirmDialog
        open={confirmingSkill !== undefined}
        title="Remove this skill?"
        detail={
          confirmingSkill
            ? `"${confirmingSkill.name}" will be removed from your agent. This can't be undone.`
            : undefined
        }
        confirm="Remove"
        onCancel={() => setConfirming(undefined)}
        onConfirm={() => {
          if (!confirmingSkill) return;
          const skill = confirmingSkill;
          setConfirming(undefined);
          void remove(skill);
        }}
      />
    </VStack>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <VStack className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      {children}
    </VStack>
  );
}

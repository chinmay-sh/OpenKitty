import { useEffect, useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { Button, colors, ErrorNotice, Field, relativeDate, s } from "./ui";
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
    if (confirming !== skill.id) return setConfirming(skill.id);
    setConfirming(undefined);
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
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.muted}>
        Skills are folders of instructions and scripts (a SKILL.md) your agent loads when a job
        needs them. Scripts run on the agent computer. You can also ask in chat, e.g. “Import the
        pdf skill from https://github.com/…”.
      </Text>
      <ErrorNotice error={error} />
      {!!notice && <Text style={[s.small, { color: "#248258" }]}>{notice}</Text>}
      {!skills ? (
        <ActivityIndicator style={{ paddingVertical: 12 }} color={colors.muted} />
      ) : !skills.length ? (
        <Text style={s.muted}>No skills yet.</Text>
      ) : (
        skills.map((skill) => (
          <View
            key={skill.id}
            style={{
              gap: 10,
              paddingVertical: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <View style={[s.between, { gap: 15 }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={s.text}>{skill.name}</Text>
                <Text style={s.small} numberOfLines={3}>
                  {skill.description}
                </Text>
                <Text style={s.small} numberOfLines={1}>
                  {skill.source.replace(/^https:\/\/github\.com\//, "GitHub: ")} · {skill.fileCount}{" "}
                  file{skill.fileCount === 1 ? "" : "s"} · Updated {relativeDate(skill.updatedAt)}
                </Text>
              </View>
              <Switch
                accessibilityLabel={`Enable ${skill.name}`}
                value={skill.enabled}
                disabled={busyId === skill.id}
                onValueChange={() => void toggle(skill)}
                trackColor={{ false: "#D8DBDE", true: colors.blueDark }}
              />
            </View>
            <Button
              small
              danger
              busy={busyId === skill.id}
              style={{ alignSelf: "flex-start" }}
              onPress={() => void remove(skill)}
            >
              {confirming === skill.id ? "Tap again to remove" : "Remove"}
            </Button>
          </View>
        ))
      )}
      <View style={{ gap: 12, marginTop: 16 }}>
        <Text style={s.label}>Import from GitHub</Text>
        <Field
          label="Repository or folder link"
          value={url}
          onChangeText={setUrl}
          placeholder="https://github.com/owner/repo"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Field
          label="Only these skills (optional)"
          value={names}
          onChangeText={setNames}
          placeholder="pdf, docx"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button primary busy={busy} disabled={!url.trim()} onPress={() => void importSkills()}>
          Import skills
        </Button>
      </View>
    </View>
  );
}

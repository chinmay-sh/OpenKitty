import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button, colors, ErrorNotice, relativeDate, s } from "./ui";
import { useWorkspace } from "./workspace";

interface ActionGrant {
  id: string;
  kind: string;
  scope: "task" | "always";
  taskId?: string;
  createdAt: string;
}

/** Human wording for a saved grant, e.g. "Always: create calendar events". */
function grantText(grant: ActionGrant) {
  const deeds: Record<string, string> = {
    "email.send": "send email",
    "calendar.create": "create calendar events",
    "calendar.update": "update calendar events",
    "calendar.delete": "delete calendar events",
  };
  return `${grant.scope === "always" ? "Always" : "This task"}: ${deeds[grant.kind] || grant.kind}`;
}

export function PermissionsSection() {
  const { api } = useWorkspace();
  const [grants, setGrants] = useState<ActionGrant[]>();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .request<{ grants: ActionGrant[] }>("/api/grants")
      .then((result) => {
        if (!cancelled) setGrants(result.grants);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api]);
  async function revoke(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.request<{ ok: boolean }>(`/api/grants/${id}`, undefined, "DELETE");
      setGrants((current) => current?.filter((grant) => grant.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(undefined);
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.heading}>Saved permissions</Text>
      <Text style={s.small}>Task and always approvals skip future reviews. Revoke any time.</Text>
      <ErrorNotice error={error} />
      {!grants ? (
        <ActivityIndicator style={{ paddingVertical: 12 }} color={colors.muted} />
      ) : !grants.length ? (
        <Text style={s.muted}>No saved permissions. Approvals ask every time.</Text>
      ) : (
        grants.map((grant) => (
          <View
            key={grant.id}
            style={[
              s.between,
              {
                gap: 15,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              },
            ]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[s.text, { flexShrink: 1 }]} numberOfLines={1}>
                {grantText(grant)}
              </Text>
              <Text style={s.small}>Saved {relativeDate(grant.createdAt)}</Text>
            </View>
            <Button small danger busy={busyId === grant.id} onPress={() => void revoke(grant.id)}>
              Revoke
            </Button>
          </View>
        ))
      )}
    </View>
  );
}

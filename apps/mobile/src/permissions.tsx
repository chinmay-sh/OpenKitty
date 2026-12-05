import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { relativeDate } from "./ui";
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
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Task and always approvals skip future reviews. Revoke any time.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {!grants ? (
        <Spinner className="py-3 text-muted-foreground" />
      ) : !grants.length ? (
        <Text className="text-sm text-muted-foreground">
          No saved permissions. Approvals ask every time.
        </Text>
      ) : (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {grants.map((grant, index) => (
            <View key={grant.id}>
              <View className="flex-row items-center gap-3 px-3.5 py-3">
                <View className="flex-1 gap-1">
                  <Text numberOfLines={1} className="text-[16px] font-medium text-foreground">
                    {grantText(grant)}
                  </Text>
                  <Text className="text-[13px] text-muted-foreground">
                    Saved {relativeDate(grant.createdAt)}
                  </Text>
                </View>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => void revoke(grant.id)}
                  isDisabled={busyId === grant.id}
                >
                  {busyId === grant.id && <ButtonSpinner className="text-destructive" />}
                  <ButtonText className="text-destructive">Revoke</ButtonText>
                </Button>
              </View>
              {index < grants.length - 1 && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      )}
    </VStack>
  );
}

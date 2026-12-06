import { KeyRound } from "lucide-react-native";
import { useContext, useEffect, useState } from "react";
import { View } from "react-native";
import { z } from "zod";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { JevInteractionContext } from "./jev-tool-card";
import { useWorkspace } from "./workspace";

const waitingSchema = z.object({ status: z.literal("waiting_approval"), requestId: z.string() });
const requestSchema = z.object({
  id: z.string(),
  kind: z.enum(["login", "submit"]),
  label: z.string(),
  origin: z.string(),
});
type LoginRequest = z.infer<typeof requestSchema>;

/** The request id when a login_with / browser_act result is waiting for the owner. */
export function waitingRequestId(result: unknown) {
  let value = result;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const parsed = waitingSchema.safeParse(value);
  return parsed.success ? parsed.data.requestId : null;
}

/** Approve or deny a sign-in or submit click right where the agent asked for it. */
export function LoginApprovalCard({ requestId }: { requestId: string }) {
  const c = usePalette();
  const { api } = useWorkspace();
  const interaction = useContext(JevInteractionContext);
  const [request, setRequest] = useState<LoginRequest | null>();
  const [decided, setDecided] = useState<"approve" | "deny">();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .request<{ requests: unknown[] }>("/api/logins/requests")
      .then(({ requests }) => {
        const match = requests
          .map((row) => requestSchema.safeParse(row))
          .find((row) => row.success && row.data.id === requestId);
        if (!cancelled) setRequest(match?.success ? match.data : null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api, requestId]);

  async function decide(decision: "approve" | "deny", always?: "site") {
    setBusy(always ?? decision);
    setError("");
    try {
      await api.request(`/api/logins/requests/${requestId}/decide`, { decision, always });
      setDecided(decision);
      // The agent retries once told; sending it here saves the owner a message.
      await interaction
        .send(decision === "approve" ? "Approved, go ahead." : "Denied. Don't do that.")
        .catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(undefined);
    }
  }

  const title = !request
    ? "Approval"
    : request.kind === "login"
      ? `Sign in to ${request.label}?`
      : `Allow a submit on ${request.label}?`;
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-2.5">
        <KeyRound size={18} color={c.primary} />
        <Text className="flex-1 text-[15px] font-semibold text-foreground">{title}</Text>
      </View>
      {request === undefined && !error ? (
        <Text className="text-sm text-muted-foreground">Checking…</Text>
      ) : decided ? (
        <Text className="text-sm text-muted-foreground">
          {decided === "approve" ? "Approved." : "Denied."}
        </Text>
      ) : request === null ? (
        <Text className="text-sm text-muted-foreground">No longer waiting for you.</Text>
      ) : request ? (
        <>
          <Text className="text-sm text-muted-foreground">
            {request.kind === "login"
              ? `The agent will type your saved login on ${request.origin}. It never sees the password.`
              : `The agent wants to press a submit-like button on ${request.origin}.`}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button size="sm" isDisabled={!!busy} onPress={() => void decide("approve")}>
              {busy === "approve" && <ButtonSpinner className="text-primary-foreground" />}
              <ButtonText>Approve</ButtonText>
            </Button>
            <Button
              size="sm"
              variant="outline"
              isDisabled={!!busy}
              onPress={() => void decide("approve", "site")}
            >
              {busy === "site" && <ButtonSpinner />}
              <ButtonText>Always for this site</ButtonText>
            </Button>
            <Button
              size="sm"
              variant="outline"
              isDisabled={!!busy}
              onPress={() => void decide("deny")}
            >
              {busy === "deny" && <ButtonSpinner />}
              <ButtonText>Deny</ButtonText>
            </Button>
          </View>
        </>
      ) : null}
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
    </View>
  );
}

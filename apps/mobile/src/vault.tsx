import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { relativeDate } from "./ui";
import { useWorkspace } from "./workspace";

interface VaultEntry {
  id: string;
  label: string;
  host: string;
  placeholder: string;
  createdAt: string;
}

/** The bare, lower-case host the server will bind this secret to, or null when it is not one. */
function normalizeHost(value: string) {
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  const bare = (host.split("/")[0] ?? "").split(":")[0]?.replace(/\.$/, "") ?? "";
  return /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(bare) ? bare : null;
}

export function VaultSection() {
  const { api } = useWorkspace();
  const [secrets, setSecrets] = useState<VaultEntry[]>();
  const [busyId, setBusyId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState<string>();
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [host, setHost] = useState("");
  const [confirmHost, setConfirmHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .request<{ secrets: VaultEntry[] }>("/api/vault")
      .then((result) => {
        if (!cancelled) setSecrets(result.secrets);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api]);
  /** The secret never lingers in component state past a save or a cancel. */
  function clearSecret() {
    setSecret("");
    setConfirmHost("");
  }
  function review() {
    setError("");
    if (!label.trim() || !secret) {
      setError("Add a label and the secret first.");
      return;
    }
    const normalized = normalizeHost(host);
    if (!normalized) {
      setError("Enter the exact API host, e.g. api.github.com.");
      return;
    }
    setConfirmHost("");
    setConfirming(normalized);
  }
  async function save() {
    if (!confirming) return;
    setBusy(true);
    setError("");
    try {
      const entry = await api.request<VaultEntry>("/api/vault", {
        label: label.trim(),
        secret,
        host: confirming,
        confirmedHost: confirming,
      });
      setSecrets((current) => [...(current || []), entry]);
      setConfirming(undefined);
      setAdding(false);
      setLabel("");
      setHost("");
      clearSecret();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.request<{ ok: boolean }>(`/api/vault/${id}`, undefined, "DELETE");
      setSecrets((current) => current?.filter((entry) => entry.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(undefined);
    }
  }
  return (
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Your agent sees only a stand-in token. The server adds the real secret to requests sent to
        this host, and nowhere else.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {!secrets ? (
        <Spinner className="py-3 text-muted-foreground" />
      ) : !secrets.length ? (
        <Text className="text-sm text-muted-foreground">No saved secrets yet.</Text>
      ) : (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {secrets.map((entry, index) => (
            <View key={entry.id}>
              <View className="flex-row items-center gap-3 px-3.5 py-3">
                <View className="flex-1 gap-1">
                  <Text numberOfLines={1} className="text-[16px] font-medium text-foreground">
                    {entry.label}
                  </Text>
                  <Text className="text-[13px] text-muted-foreground">
                    {entry.host} · Added {relativeDate(entry.createdAt)}
                  </Text>
                </View>
                <Button
                  size="sm"
                  variant="destructive"
                  onPress={() => void remove(entry.id)}
                  isDisabled={busyId === entry.id}
                >
                  {busyId === entry.id && <ButtonSpinner className="text-white" />}
                  <ButtonText>Delete</ButtonText>
                </Button>
              </View>
              {index < secrets.length - 1 && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      )}
      {confirming ? (
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Confirm destination</Text>
          <Text className="text-sm text-foreground">
            Only send this secret to{" "}
            <Text className="font-semibold text-foreground">{confirming}</Text>?
          </Text>
          <Field label="Type the host to confirm">
            <Input className="h-12 rounded-xl">
              <InputField
                value={confirmHost}
                onChangeText={setConfirmHost}
                placeholder={confirming}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Input>
          </Field>
          <View className="flex-row flex-wrap items-center gap-2.5">
            <Button
              size="lg"
              className="h-12 rounded-xl"
              onPress={() => void save()}
              isDisabled={busy || confirmHost.trim().toLowerCase() !== confirming}
            >
              {busy && <ButtonSpinner className="text-primary-foreground" />}
              <ButtonText>Confirm</ButtonText>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl"
              isDisabled={busy}
              onPress={() => {
                setConfirming(undefined);
                clearSecret();
              }}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
          </View>
        </View>
      ) : adding ? (
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Add secret</Text>
          <Field label="Label">
            <Input className="h-12 rounded-xl">
              <InputField value={label} onChangeText={setLabel} placeholder="GitHub key" />
            </Input>
          </Field>
          <Field label="Secret">
            <Input className="h-12 rounded-xl">
              <InputField
                value={secret}
                onChangeText={setSecret}
                placeholder="Paste the real secret"
                secureTextEntry
              />
            </Input>
          </Field>
          <Field label="API host">
            <Input className="h-12 rounded-xl">
              <InputField
                value={host}
                onChangeText={setHost}
                placeholder="api.github.com"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Input>
          </Field>
          <View className="flex-row flex-wrap items-center gap-2.5">
            <Button size="lg" className="h-12 rounded-xl" onPress={review} isDisabled={busy}>
              {busy && <ButtonSpinner className="text-primary-foreground" />}
              <ButtonText>Add secret</ButtonText>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl"
              isDisabled={busy}
              onPress={() => {
                setAdding(false);
                clearSecret();
              }}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
          </View>
        </View>
      ) : (
        <Button className="self-start px-5" onPress={() => setAdding(true)}>
          <ButtonText>Add secret</ButtonText>
        </Button>
      )}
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

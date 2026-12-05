import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button, colors, ErrorNotice, Field, relativeDate, s } from "./ui";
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
    <View style={{ gap: 4 }}>
      <Text style={s.heading}>Secret vault</Text>
      <Text style={s.small}>
        Your agent sees only a stand-in token. The server adds the real secret to requests sent to
        this host, and nowhere else.
      </Text>
      <ErrorNotice error={error} />
      {!secrets ? (
        <ActivityIndicator style={{ paddingVertical: 12 }} color={colors.muted} />
      ) : !secrets.length ? (
        <Text style={s.muted}>No saved secrets.</Text>
      ) : (
        secrets.map((entry) => (
          <View
            key={entry.id}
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
                {entry.label}
              </Text>
              <Text style={s.small}>
                {entry.host} · Added {relativeDate(entry.createdAt)}
              </Text>
            </View>
            <Button small danger busy={busyId === entry.id} onPress={() => void remove(entry.id)}>
              Delete
            </Button>
          </View>
        ))
      )}
      {confirming ? (
        <View style={{ gap: 12, marginTop: 16 }}>
          <Text style={s.label}>Confirm destination</Text>
          <Text style={s.text}>
            Only send this secret to <Text style={{ fontWeight: "600" }}>{confirming}</Text>?
          </Text>
          <Field
            label="Type the host to confirm"
            value={confirmHost}
            onChangeText={setConfirmHost}
            placeholder={confirming}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={[s.row, { gap: 10, flexWrap: "wrap" }]}>
            <Button
              primary
              busy={busy}
              disabled={confirmHost.trim().toLowerCase() !== confirming}
              onPress={() => void save()}
            >
              Confirm
            </Button>
            <Button
              disabled={busy}
              onPress={() => {
                setConfirming(undefined);
                clearSecret();
              }}
            >
              Cancel
            </Button>
          </View>
        </View>
      ) : adding ? (
        <View style={{ gap: 12, marginTop: 16 }}>
          <Text style={s.label}>Add secret</Text>
          <Field label="Label" value={label} onChangeText={setLabel} placeholder="GitHub key" />
          <Field
            label="Secret"
            value={secret}
            onChangeText={setSecret}
            placeholder="Paste the real secret"
            secureTextEntry
          />
          <Field
            label="API host"
            value={host}
            onChangeText={setHost}
            placeholder="api.github.com"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={[s.row, { gap: 10, flexWrap: "wrap" }]}>
            <Button busy={busy} onPress={review}>
              Add secret
            </Button>
            <Button
              disabled={busy}
              onPress={() => {
                setAdding(false);
                clearSecret();
              }}
            >
              Cancel
            </Button>
          </View>
        </View>
      ) : (
        <Button small onPress={() => setAdding(true)}>
          Add secret
        </Button>
      )}
    </View>
  );
}

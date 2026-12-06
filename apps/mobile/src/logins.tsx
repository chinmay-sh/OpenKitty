import { type ReactNode, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ApiError } from "./api-response";
import { relativeDate } from "./ui";
import { useWorkspace } from "./workspace";

interface LoginEntry {
  id: string;
  label: string;
  origin: string;
  loginUrl: string;
  username: string;
  alwaysAllow: boolean;
  createdAt: string;
  lastUsedAt?: string;
  source: "saved" | "bitwarden";
}

/** What GET /api/logins returns: the logins, Bitwarden's state and the approval settings. */
interface LoginsResponse {
  logins: LoginEntry[];
  bitwarden: { status: "off" | "ok" } | { status: "unavailable"; error: string };
  alwaysAllowAll: boolean;
  alwaysAllowSubmits: boolean;
  /** The origins where submit-like clicks never ask. */
  submitSites: string[];
}

type ApprovalSetting = "alwaysAllowAll" | "alwaysAllowSubmits";

/** A sign-in or a submit the agent is waiting for the owner to approve. */
interface LoginRequest {
  id: string;
  kind: "login" | "submit";
  loginId: string;
  label: string;
  origin: string;
  threadId?: string;
  taskId?: string;
  status: "awaiting_review" | "approved" | "denied" | "used" | "closed";
  createdAt: string;
  expiresAt: string;
}

/** The three answers to a request; "site" approves and never asks again on that site. */
type Decision = "approve" | "deny" | "site";

/** The bare host of an https origin, for a short readable row. */
function originHost(origin: string) {
  try {
    return new URL(origin).host || origin;
  } catch {
    return origin;
  }
}

/**
 * The host the server binds a login to for the site the owner typed, or the reason the server
 * would refuse it. Same rules as loginSite on the server, which checks them again. A leading
 * "www." is kept: the server treats it as part of the site.
 */
function loginHost(site: string): { host: string } | { error: string } {
  const raw = site.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { error: "Enter the site's address, e.g. linkedin.com" };
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.port || !/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(host))
    return { error: "Logins need a public https site without a port, e.g. linkedin.com" };
  return { host };
}

export function LoginsSection() {
  const { api } = useWorkspace();
  const [data, setData] = useState<LoginsResponse>();
  const [busyId, setBusyId] = useState<string>();
  const [togglingId, setTogglingId] = useState<string>();
  const [busySetting, setBusySetting] = useState<ApprovalSetting>();
  const [busySite, setBusySite] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState<string>();
  const [label, setLabel] = useState("");
  const [site, setSite] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmHost, setConfirmHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** The server predates website logins (no /api/logins). */
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api
      .request<LoginsResponse>("/api/logins")
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) setOutdated(true);
        else setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api]);
  /** Re-reads the lists after "Always for this site" changed one of them on the server. */
  async function refresh() {
    try {
      setData(await api.request<LoginsResponse>("/api/logins"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  /** The password never lingers in component state past a save or a cancel. */
  function clearPassword() {
    setPassword("");
    setConfirmHost("");
  }
  function review() {
    setError("");
    if (!label.trim() || !password) {
      setError("Add a label and the password first.");
      return;
    }
    const target = loginHost(site);
    if ("error" in target) {
      setError(target.error);
      return;
    }
    setConfirmHost("");
    setConfirming(target.host);
  }
  async function save() {
    if (!confirming) return;
    setBusy(true);
    setError("");
    try {
      const entry = await api.request<LoginEntry>("/api/logins", {
        label: label.trim(),
        site: site.trim(),
        confirmedHost: confirming,
        username: username.trim(),
        password,
      });
      setData((current) => current && { ...current, logins: [...current.logins, entry] });
      // Saved before the first load arrived: read the lists rather than show one without it.
      if (!data) void refresh();
      setConfirming(undefined);
      setAdding(false);
      setLabel("");
      setSite("");
      setUsername("");
      clearPassword();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function toggleAlwaysAllow(login: LoginEntry) {
    setTogglingId(login.id);
    setError("");
    try {
      const updated = await api.request<LoginEntry>(
        `/api/logins/${login.id}`,
        { alwaysAllow: !login.alwaysAllow },
        "PATCH",
      );
      setData(
        (current) =>
          current && {
            ...current,
            logins: current.logins.map((entry) => (entry.id === updated.id ? updated : entry)),
          },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTogglingId(undefined);
    }
  }
  async function remove(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.request<{ ok: boolean }>(`/api/logins/${id}`, undefined, "DELETE");
      setData(
        (current) =>
          current && { ...current, logins: current.logins.filter((entry) => entry.id !== id) },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(undefined);
    }
  }
  async function setSetting(key: ApprovalSetting) {
    if (!data) return;
    setBusySetting(key);
    setError("");
    try {
      const next = await api.request<Record<ApprovalSetting, boolean>>(
        "/api/logins/settings",
        { [key]: !data[key] },
        "PUT",
      );
      setData((current) => current && { ...current, ...next });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusySetting(undefined);
    }
  }
  async function removeSubmitSite(origin: string) {
    setBusySite(origin);
    setError("");
    try {
      await api.request<{ origin: string; alwaysAllow: boolean }>(
        "/api/logins/submit-sites",
        { origin, alwaysAllow: false },
        "PUT",
      );
      setData(
        (current) =>
          current && {
            ...current,
            submitSites: current.submitSites.filter((allowed) => allowed !== origin),
          },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusySite(undefined);
    }
  }
  const bitwarden = data?.bitwarden;
  const logins = data?.logins;
  const submitSites = data?.submitSites ?? [];
  if (outdated)
    return (
      <View className="gap-2 rounded-2xl border border-border bg-card p-4">
        <Text className="text-base font-semibold text-foreground">Update your server</Text>
        <Text className="text-sm leading-5 text-muted-foreground">
          Website logins and Bitwarden need a newer OpenKitty server than the one this app is
          connected to. Update it (docker compose pull, then docker compose up -d) and open this
          screen again.
        </Text>
      </View>
    );
  const fromBitwarden = logins?.filter((login) => login.source === "bitwarden").length ?? 0;
  return (
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Your agent signs in with these but never sees the password. It types them only on the
        login's own site.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      <LoginRequestsList onAlwaysChanged={() => void refresh()} />
      {!data ? (
        !error && <Spinner className="py-3 text-muted-foreground" />
      ) : !logins?.length ? (
        <Text className="text-sm text-muted-foreground">No saved logins yet.</Text>
      ) : (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {logins.map((login, index) => (
            <View key={login.id}>
              <View className="gap-1 px-3.5 py-3">
                <Text numberOfLines={1} className="text-[16px] font-medium text-foreground">
                  {login.label}
                </Text>
                <Text className="text-[13px] text-muted-foreground">
                  {[
                    originHost(login.origin),
                    login.username || "no username",
                    // Bitwarden items have no added date on this server.
                    ...(login.createdAt ? [`Added ${relativeDate(login.createdAt)}`] : []),
                    ...(login.source === "bitwarden" ? ["Bitwarden"] : []),
                  ].join(" · ")}
                </Text>
              </View>
              <View className="flex-row items-center gap-3 px-3.5 pb-3">
                <View className="flex-1 flex-row items-center gap-2.5">
                  <Text className="text-sm text-muted-foreground">Always allow</Text>
                  <Switch
                    accessibilityLabel={`Always allow ${login.label}`}
                    value={login.alwaysAllow}
                    disabled={busyId === login.id || togglingId === login.id}
                    onValueChange={() => void toggleAlwaysAllow(login)}
                  />
                </View>
                {login.source !== "bitwarden" && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onPress={() => void remove(login.id)}
                    isDisabled={togglingId === login.id}
                  >
                    {busyId === login.id && <ButtonSpinner className="text-white" />}
                    <ButtonText>Delete</ButtonText>
                  </Button>
                )}
              </View>
              {index < logins.length - 1 && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      )}
      {confirming ? (
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Confirm site</Text>
          <Text className="text-sm text-foreground">
            Only type this password on{" "}
            <Text className="font-semibold text-foreground">{confirming}</Text>?
          </Text>
          <Field label="Type the site to confirm">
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
              <ButtonText>Save login</ButtonText>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl"
              isDisabled={busy}
              onPress={() => {
                setConfirming(undefined);
                clearPassword();
              }}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
          </View>
        </View>
      ) : adding ? (
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Add login</Text>
          <Field label="Label">
            <Input className="h-12 rounded-xl">
              <InputField value={label} onChangeText={setLabel} placeholder="LinkedIn" />
            </Input>
          </Field>
          <Field label="Site">
            <Input className="h-12 rounded-xl">
              <InputField
                value={site}
                onChangeText={setSite}
                placeholder="linkedin.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </Input>
          </Field>
          <Field label="Username">
            <Input className="h-12 rounded-xl">
              <InputField
                value={username}
                onChangeText={setUsername}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Input>
          </Field>
          <Field label="Password">
            <Input className="h-12 rounded-xl">
              <InputField
                value={password}
                onChangeText={setPassword}
                placeholder="The account's password"
                secureTextEntry
              />
            </Input>
          </Field>
          <View className="flex-row flex-wrap items-center gap-2.5">
            <Button size="lg" className="h-12 rounded-xl" onPress={review} isDisabled={busy}>
              <ButtonText>Continue</ButtonText>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl"
              isDisabled={busy}
              onPress={() => {
                setAdding(false);
                clearPassword();
              }}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
          </View>
        </View>
      ) : (
        <Button className="self-start px-5" onPress={() => setAdding(true)}>
          <ButtonText>Add login</ButtonText>
        </Button>
      )}
      {!!bitwarden && (
        <View className="gap-1.5 rounded-2xl border border-border bg-card p-4">
          <Text className="text-base font-semibold text-foreground">Bitwarden</Text>
          {bitwarden.status === "ok" ? (
            <Text className="text-sm leading-5 text-muted-foreground">
              Connected. {fromBitwarden} {fromBitwarden === 1 ? "login" : "logins"} from your vault
              {fromBitwarden ? " are listed above with a Bitwarden tag" : ""}. Edit them in
              Bitwarden.
            </Text>
          ) : bitwarden.status === "unavailable" ? (
            <Text accessibilityRole="alert" className="text-sm leading-5 text-destructive">
              {bitwarden.error}
            </Text>
          ) : (
            <Text className="text-sm leading-5 text-muted-foreground">
              Not set up. To let the agent use your Bitwarden logins, add BW_CLIENTID,
              BW_CLIENTSECRET and BW_PASSWORD to the server's .env and restart it. It uses Bitwarden
              cloud unless you also set BW_SERVER_URL for your own server. Steps: self-hosting
              guide, "Website logins and Bitwarden".
            </Text>
          )}
        </View>
      )}
      <View className="gap-4 rounded-2xl border border-border bg-card p-4">
        <Text className="text-base font-semibold text-foreground">Approvals</Text>
        <ApprovalRow
          label="Sign in without asking"
          description="Skip the approval for every saved login."
          value={data?.alwaysAllowAll ?? false}
          disabled={!data || !!busySetting}
          onChange={() => void setSetting("alwaysAllowAll")}
        />
        <ApprovalRow
          label="Submit forms without asking"
          description="Let the agent press submit-like buttons on any site."
          value={data?.alwaysAllowSubmits ?? false}
          disabled={!data || !!busySetting}
          onChange={() => void setSetting("alwaysAllowSubmits")}
        />
        {!!submitSites.length && (
          <>
            <View className="h-px bg-border" />
            <View className="gap-2">
              <Text className="text-sm font-medium text-foreground">Sites allowed to submit</Text>
              {submitSites.map((origin) => (
                <View key={origin} className="flex-row items-center gap-3">
                  <Text numberOfLines={1} className="flex-1 text-[13px] text-muted-foreground">
                    {originHost(origin)}
                  </Text>
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => void removeSubmitSite(origin)}
                    isDisabled={!!busySite}
                  >
                    {busySite === origin && <ButtonSpinner className="text-foreground" />}
                    <ButtonText>Remove</ButtonText>
                  </Button>
                </View>
              ))}
            </View>
          </>
        )}
      </View>
    </VStack>
  );
}

/** Sign-ins and submits the agent is waiting on; polls the server every 5 s while mounted. */
export function LoginRequestsList({
  onAlwaysChanged,
  taskId,
}: {
  /** "Always for this site" changed a saved login or an allowed submit site on the server. */
  onAlwaysChanged?: () => void;
  /** Only the requests of this background task. */
  taskId?: string;
}) {
  const { api } = useWorkspace();
  const [requests, setRequests] = useState<LoginRequest[]>();
  const [pending, setPending] = useState<{ id: string; decision: Decision }>();
  const [error, setError] = useState("");
  /** Bumped by every decision, so a poll that started before it cannot bring the request back. */
  const version = useRef(0);
  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    async function load() {
      const started = version.current;
      try {
        const result = await api.request<{ requests: LoginRequest[] }>("/api/logins/requests");
        if (cancelled || started !== version.current) return;
        // Only a failed first load shows an error here; later ones are about a decision.
        if (!loaded) setError("");
        loaded = true;
        setRequests(taskId ? result.requests.filter((r) => r.taskId === taskId) : result.requests);
      } catch (e) {
        // An older server has no approvals to show; stop asking it.
        if (e instanceof ApiError && e.status === 404) {
          clearInterval(timer);
          return;
        }
        // After the first load a failed poll keeps the last list; the next one is 5 s away.
        if (!cancelled && !loaded) setError(e instanceof Error ? e.message : String(e));
      }
    }
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api, taskId]);
  async function decide(request: LoginRequest, decision: Decision) {
    setPending({ id: request.id, decision });
    setError("");
    try {
      await api.request<LoginRequest>(
        `/api/logins/requests/${request.id}/decide`,
        decision === "site" ? { decision: "approve", always: "site" } : { decision },
      );
      version.current += 1;
      setRequests((current) => current?.filter((item) => item.id !== request.id));
      if (decision === "site") onAlwaysChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(undefined);
    }
  }
  const waiting = requests ?? [];
  if (!error && !waiting.length) return null;
  return (
    <VStack className="gap-3">
      {!!waiting.length && (
        <Text className="text-base font-semibold text-foreground">Waiting for you</Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {waiting.map((request) => {
        const deciding = (decision: Decision) =>
          pending?.id === request.id && pending.decision === decision;
        return (
          <View key={request.id} className="gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="gap-1">
              <Text className="text-[16px] font-medium text-foreground">
                {request.kind === "login"
                  ? `Sign in to ${request.label}?`
                  : `Allow a submit on ${request.label}?`}
              </Text>
              <Text className="text-[13px] text-muted-foreground">{request.origin}</Text>
            </View>
            <View className="flex-row flex-wrap items-center gap-2.5">
              <Button
                onPress={() => void decide(request, "approve")}
                isDisabled={pending?.id === request.id}
              >
                {deciding("approve") && <ButtonSpinner className="text-primary-foreground" />}
                <ButtonText>Approve</ButtonText>
              </Button>
              <Button
                variant="outline"
                onPress={() => void decide(request, "deny")}
                isDisabled={pending?.id === request.id}
              >
                {deciding("deny") && <ButtonSpinner className="text-foreground" />}
                <ButtonText>Deny</ButtonText>
              </Button>
              <Button
                variant="outline"
                onPress={() => void decide(request, "site")}
                isDisabled={pending?.id === request.id}
              >
                {deciding("site") && <ButtonSpinner className="text-foreground" />}
                <ButtonText>Always for this site</ButtonText>
              </Button>
            </View>
          </View>
        );
      })}
    </VStack>
  );
}

/** A switch with its title and a one-line muted description, as the approval settings use. */
function ApprovalRow({
  label,
  description,
  value,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1 gap-0.5">
        <Text className="text-[15px] font-medium text-foreground">{label}</Text>
        <Text className="text-[13px] text-muted-foreground">{description}</Text>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      />
    </View>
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

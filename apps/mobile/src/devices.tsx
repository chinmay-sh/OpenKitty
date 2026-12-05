import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button, Chip, colors, ErrorNotice, relativeDate, s } from "./ui";
import { useWorkspace } from "./workspace";

interface DeviceSession {
  id: string;
  deviceName: string;
  createdAt?: number;
  lastSeenAt?: number;
  expiresAt: number;
  current: boolean;
}

export function DevicesSection() {
  const { api } = useWorkspace();
  const [devices, setDevices] = useState<DeviceSession[]>();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .request<{ devices: DeviceSession[] }>("/api/sessions")
      .then((result) => {
        if (!cancelled) setDevices(result.devices);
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
      await api.request<{ ok: boolean }>(`/api/sessions/${id}`, undefined, "DELETE");
      setDevices((current) => current?.filter((device) => device.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(undefined);
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.heading}>Signed-in devices</Text>
      <Text style={s.small}>Devices stay signed in for 30 days after their last use.</Text>
      <ErrorNotice error={error} />
      {!devices ? (
        <ActivityIndicator style={{ paddingVertical: 12 }} color={colors.muted} />
      ) : (
        devices.map((device) => (
          <View
            key={device.id}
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
              <View style={[s.row, { gap: 7 }]}>
                <Text style={[s.text, { flexShrink: 1 }]} numberOfLines={1}>
                  {device.deviceName}
                </Text>
                {device.current && <Chip>This device</Chip>}
              </View>
              <Text style={s.small}>
                {device.lastSeenAt
                  ? `Last active ${relativeDate(new Date(device.lastSeenAt).toISOString())}`
                  : "Never active"}
              </Text>
            </View>
            {!device.current && (
              <Button
                small
                danger
                busy={busyId === device.id}
                onPress={() => void revoke(device.id)}
              >
                Sign out
              </Button>
            )}
          </View>
        ))
      )}
    </View>
  );
}

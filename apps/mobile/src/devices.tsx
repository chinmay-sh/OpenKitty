import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { relativeDate } from "./ui";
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
    <VStack className="gap-4">
      <Text className="text-sm leading-5 text-muted-foreground">
        Devices stay signed in for 30 days after their last use.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {!devices ? (
        <Spinner className="py-3 text-muted-foreground" />
      ) : devices.length > 0 ? (
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {devices.map((device, index) => (
            <View key={device.id}>
              <View className="flex-row items-center gap-3 px-3.5 py-3">
                <View className="flex-1 gap-1">
                  <View className="flex-row items-center gap-2">
                    <Text
                      numberOfLines={1}
                      className="shrink text-[16px] font-medium text-foreground"
                    >
                      {device.deviceName}
                    </Text>
                    {device.current && (
                      <View className="rounded-full bg-accent px-2 py-0.5">
                        <Text className="text-xs text-primary">This device</Text>
                      </View>
                    )}
                  </View>
                  <Text className="text-[13px] text-muted-foreground">
                    {device.lastSeenAt
                      ? `Last active ${relativeDate(new Date(device.lastSeenAt).toISOString())}`
                      : "Never active"}
                  </Text>
                </View>
                {!device.current && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => void revoke(device.id)}
                    isDisabled={busyId === device.id}
                  >
                    {busyId === device.id && <ButtonSpinner className="text-destructive" />}
                    <ButtonText className="text-destructive">Sign out</ButtonText>
                  </Button>
                )}
              </View>
              {index < devices.length - 1 && <View className="h-px bg-border" />}
            </View>
          ))}
        </View>
      ) : null}
    </VStack>
  );
}

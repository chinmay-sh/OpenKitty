import { Stack, useLocalSearchParams } from "expo-router";
import { Eye } from "lucide-react-native";
import { Page } from "@/components/app/page";
import { MonitorCard } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { Empty } from "@/src/ui";

export default function MonitorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useAgentWorkspace();
  const monitor = data?.monitors.find((m) => m.id === id);
  return (
    <Page>
      <Stack.Screen options={{ title: monitor?.title ?? "Tracking" }} />
      {monitor ? (
        <MonitorCard monitor={monitor} />
      ) : (
        <Empty icon={Eye} title="Not tracked anymore" detail="It may have been stopped." />
      )}
    </Page>
  );
}

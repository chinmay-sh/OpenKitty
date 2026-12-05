import { router } from "expo-router";
import { Page } from "@/components/app/page";
import { MonitorForm } from "@/src/agent-ui";

export default function TrackScreen() {
  return (
    <Page>
      <MonitorForm onDone={() => router.back()} />
    </Page>
  );
}

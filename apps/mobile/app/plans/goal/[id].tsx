import { Stack, useLocalSearchParams } from "expo-router";
import { Target } from "lucide-react-native";
import { Page } from "@/components/app/page";
import { GoalCard } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { Empty } from "@/src/ui";

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useAgentWorkspace();
  const goal = data?.goals.find((g) => g.id === id);
  return (
    <Page>
      <Stack.Screen options={{ title: goal?.title ?? "Goal" }} />
      {goal ? (
        <GoalCard goal={goal} />
      ) : (
        <Empty icon={Target} title="Goal not found" detail="It may have been removed." />
      )}
    </Page>
  );
}

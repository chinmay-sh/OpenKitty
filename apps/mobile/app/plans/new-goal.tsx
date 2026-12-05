import { router, useLocalSearchParams } from "expo-router";
import { Page } from "@/components/app/page";
import { GoalForm } from "@/src/agent-ui";

export default function NewGoalScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  return (
    <Page>
      <GoalForm category={category} onDone={() => router.back()} />
    </Page>
  );
}

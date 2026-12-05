import { Stack, useLocalSearchParams } from "expo-router";
import { Details } from "@/src/details";
import { takeDetail } from "@/src/state/workspace-provider";
import { Undo2 } from "lucide-react-native";
import { Empty, SheetsAsScreen } from "@/src/ui";

/** Whatever `open()` was given (a task, a mail, a file, a review…), as a full screen. */
export default function DetailScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const detail = takeDetail(key);
  // A reload loses the in-memory detail; say so rather than showing a blank screen.
  if (!detail)
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        <Empty
          icon={Undo2}
          title="This page is no longer open"
          detail="Go back and open it again."
        />
      </>
    );
  return (
    <SheetsAsScreen>
      <Details detail={detail} />
    </SheetsAsScreen>
  );
}

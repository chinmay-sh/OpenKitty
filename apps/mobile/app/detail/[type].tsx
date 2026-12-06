import { Stack, useLocalSearchParams } from "expo-router";
import { Undo2 } from "lucide-react-native";
import { detailFromRoute } from "@/src/detail-route";
import { Details } from "@/src/details";
import { Empty } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

/** A mail, file, review, browser, draft or delegate form as a full screen, rebuilt from its URL. */
export default function DetailScreen() {
  const { type, ...params } = useLocalSearchParams<Record<string, string>>();
  const { workspace } = useWorkspace();
  const detail = detailFromRoute(type ?? "", params, workspace);
  if (!detail)
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        <Empty
          icon={Undo2}
          title="This is no longer here"
          detail="It may have been deleted, or it came from a search. Go back and open it again."
        />
      </>
    );
  return <Details detail={detail} />;
}

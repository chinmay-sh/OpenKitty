import { router } from "expo-router";
import {
  Bot,
  ChevronRight,
  FileText,
  Globe,
  History,
  Lock,
  LogOut,
  Mic,
  MonitorSmartphone,
  Plug,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { AppearanceRow } from "@/components/app/settings/appearance-row";
import {
  Card,
  LargeTitleScrollView,
  LinkRow,
  Section,
  tints,
  ValueRow,
} from "@/components/app/settings/settings-list";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
} from "@/components/ui/alert-dialog";
import { Button, ButtonText } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { statusLabel } from "@/src/agent-ui";
import { useAgentWorkspace } from "@/src/agent-workspace";
import { useSession } from "@/src/state/session";
import { usePalette } from "@/src/theme/palette";
import { Mascot } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

/** The You tab: the agent's profile, its apps and connections, privacy, and preferences. */
export default function YouTab() {
  const { workspace: w } = useWorkspace();
  const { data } = useAgentWorkspace();
  const { signOut } = useSession();
  const [confirming, setConfirming] = useState(false);
  const google = w.connections.find((item) => item.id === "google");
  const googleStatus =
    google?.status === "connected"
      ? "Connected"
      : google?.status === "sample"
        ? "Local data"
        : "Not connected";
  const name = data?.identity.name || "OpenKitty";
  const subtitle = data?.identity.tone ? `${statusLabel(data.identity.tone)} tone` : "Your agent";
  return (
    <LargeTitleScrollView title="You">
      <View className="gap-7 pt-2">
        <ProfileCard
          name={name}
          avatar={data?.identity.avatar}
          subtitle={subtitle}
          onPress={() => router.push("/settings/personality")}
        />
        <Section title="Your stuff" delay={70}>
          <LinkRow
            icon={FileText}
            tint={tints.amber}
            label="Documents"
            onPress={() => router.push("/files")}
          />
        </Section>
        <Section title="Connections" delay={140}>
          <LinkRow
            icon={Globe}
            tint={tints.sky}
            label="Google"
            value={googleStatus}
            onPress={() => router.push("/settings/google")}
          />
          <LinkRow
            icon={Plug}
            tint={tints.violet}
            label="Custom tools (MCP)"
            onPress={() => router.push("/settings/mcp")}
          />
          <LinkRow
            icon={Sparkles}
            tint={tints.indigo}
            label="Skills"
            onPress={() => router.push("/settings/skills")}
          />
        </Section>
        <Section title="Privacy & security" delay={210}>
          <LinkRow
            icon={Lock}
            tint={tints.teal}
            label="Secret vault"
            onPress={() => router.push("/settings/vault")}
          />
          <LinkRow
            icon={ShieldCheck}
            tint={tints.green}
            label="Saved permissions"
            onPress={() => router.push("/settings/permissions")}
          />
          <LinkRow
            icon={MonitorSmartphone}
            tint={tints.indigo}
            label="Signed-in devices"
            onPress={() => router.push("/settings/devices")}
          />
        </Section>
        <Section
          title="Preferences"
          delay={280}
          footer="Dark mode arrives as screens move to the new design."
        >
          <LinkRow
            icon={Mic}
            tint={tints.teal}
            label="Voice"
            onPress={() => router.push("/settings/voice")}
          />
          <AppearanceRow />
        </Section>
        <Section title="About" delay={350}>
          <ValueRow
            icon={Server}
            tint={tints.green}
            label="Environment"
            value={w.mode === "sample" ? "Local · example data" : "Live workspace"}
          />
          <ValueRow
            icon={Bot}
            tint={tints.blue}
            label="Assistant"
            value={
              w.runtime.provider === "sample"
                ? "Guided workflows"
                : w.runtime.configured
                  ? "Model connected"
                  : "Model not configured"
            }
          />
          <ValueRow
            icon={History}
            tint={tints.sky}
            label="Chat history"
            value="Stored on your server"
          />
        </Section>
        <Animated.View entering={FadeInDown.delay(420).duration(420)}>
          <Card>
            <LinkRow
              icon={LogOut}
              tint={tints.rose}
              label="Sign out"
              destructive
              last
              onPress={() => setConfirming(true)}
            />
          </Card>
        </Animated.View>
      </View>
      <AlertDialog isOpen={confirming} onClose={() => setConfirming(false)} useRNModal>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogHeader>
            <Text className="text-lg font-semibold text-foreground">Sign out of OpenKitty?</Text>
          </AlertDialogHeader>
          <AlertDialogBody>
            <Text className="text-sm leading-5 text-muted-foreground">
              Your workspace and its history stay on your server. You can sign back in with your
              workspace access key.
            </Text>
          </AlertDialogBody>
          <AlertDialogFooter>
            <Button
              variant="outline"
              className="h-11 rounded-xl"
              onPress={() => setConfirming(false)}
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
            <Button variant="destructive" className="h-11 rounded-xl" onPress={signOut}>
              <ButtonText>Sign out</ButtonText>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LargeTitleScrollView>
  );
}

/**
 * The agent's profile: mascot, name and tone. Pressing it springs down to 0.97 and back, and
 * pushes the Personality & memory screen.
 */
function ProfileCard({
  name,
  avatar,
  subtitle,
  onPress,
}: {
  name: string;
  avatar?: "sky" | "sand" | "lilac";
  subtitle: string;
  onPress: () => void;
}) {
  const c = usePalette();
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const spring = { damping: 18, stiffness: 260, mass: 0.7 };
  return (
    <Animated.View entering={FadeInDown.duration(420)}>
      <Animated.View style={scaleStyle}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${subtitle}. Personality and memory`}
          onPress={onPress}
          onPressIn={() => {
            scale.value = withSpring(0.97, spring);
          }}
          onPressOut={() => {
            scale.value = withSpring(1, spring);
          }}
          className="m-1 flex-row items-center gap-3.5 rounded-[20px] border border-border bg-card px-3.5 py-3 active:bg-muted"
        >
          <Mascot size={56} variant={avatar} />
          <View className="shrink flex-1">
            <Text numberOfLines={1} className="text-[17px] font-semibold text-foreground">
              {name}
            </Text>
            <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
              {subtitle}
            </Text>
          </View>
          <View className="h-7 w-7 items-center justify-center rounded-full bg-muted">
            <ChevronRight size={16} color={c.mutedForeground} />
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

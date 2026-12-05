import { type ReactNode, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Input, InputField } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useSession } from "@/src/state/session";
import { Mascot } from "@/src/ui";

export default function SignIn() {
  const { server: savedServer, busy, error, connect } = useSession();
  const insets = useSafeAreaInsets();
  const [server, setServer] = useState(savedServer);
  const [accessKey, setAccessKey] = useState("");
  const submit = () => void connect(accessKey.trim() || undefined, server);
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 24,
      }}
    >
      <VStack className="w-full max-w-[420px] self-center gap-8">
        <VStack className="items-center gap-3">
          <Mascot size={76} />
          <Text className="text-center text-3xl font-semibold tracking-tight text-foreground">
            Welcome to OpenKitty
          </Text>
          <Text className="text-center text-base text-muted-foreground">
            A little room for your day.
          </Text>
        </VStack>

        <VStack className="gap-5 rounded-3xl border border-border bg-card p-5">
          <Field label="Server address">
            <Input className="h-12 rounded-xl">
              <InputField
                value={server}
                onChangeText={setServer}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                textContentType="URL"
                placeholder="openkitty.example.ts.net"
                returnKeyType="next"
              />
            </Input>
          </Field>
          <Field label="Workspace access key">
            <Input className="h-12 rounded-xl">
              <InputField
                value={accessKey}
                onChangeText={setAccessKey}
                secureTextEntry
                autoCapitalize="none"
                placeholder="Required for a live workspace"
                returnKeyType="go"
                onSubmitEditing={submit}
              />
            </Input>
          </Field>
          {!!error && (
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {error}
            </Text>
          )}
          <Button size="lg" className="h-12 rounded-xl" onPress={submit} isDisabled={busy}>
            {busy && <ButtonSpinner className="text-primary-foreground" />}
            <ButtonText className="text-base font-semibold">
              {busy ? "Connecting…" : "Open workspace"}
            </ButtonText>
          </Button>
        </VStack>

        <Text className="text-center text-sm leading-5 text-muted-foreground">
          The access key is in your server&apos;s logs:{" "}
          <Text className="font-semibold text-foreground">docker compose logs openkitty</Text>.
          Local sample workspaces open without one.
        </Text>
      </VStack>
    </KeyboardAwareScrollView>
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

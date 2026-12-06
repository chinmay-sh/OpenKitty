import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { Text } from "@/components/ui/text";
import { LoginsSection } from "@/src/logins";
import { VaultSection } from "@/src/vault";

/** The secret vault — now its own screen instead of a pop-up under the chat. */
export default function VaultSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
        API secrets
      </Text>
      <VaultSection />
      <Text accessibilityRole="header" className="mt-6 text-base font-semibold text-foreground">
        Website logins
      </Text>
      <LoginsSection />
    </SettingsScreenBody>
  );
}

import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { VaultSection } from "@/src/vault";

/** The secret vault — now its own screen instead of a pop-up under the chat. */
export default function VaultSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <VaultSection />
    </SettingsScreenBody>
  );
}

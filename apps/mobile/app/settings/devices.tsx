import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { DevicesSection } from "@/src/devices";

/** Signed-in devices; the existing section, wrapped in the screen's padding. */
export default function DevicesSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <DevicesSection />
    </SettingsScreenBody>
  );
}

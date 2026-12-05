import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { PermissionsSection } from "@/src/permissions";

/** Saved permissions (approvals the agent keeps); the existing section, in the screen's padding. */
export default function PermissionsSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <PermissionsSection />
    </SettingsScreenBody>
  );
}

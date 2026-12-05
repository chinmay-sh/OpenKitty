import { GoogleConnection } from "@/components/app/settings/google-connection";
import { SettingsScreenBody } from "@/components/app/settings/settings-list";

/** Google (Gmail & Calendar) connect, upgrade and disconnect. */
export default function GoogleSettingsScreen() {
  return (
    <SettingsScreenBody>
      <GoogleConnection />
    </SettingsScreenBody>
  );
}

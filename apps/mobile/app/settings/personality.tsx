import { PersonalityEditor } from "@/components/app/settings/personality-editor";
import { SettingsScreenBody } from "@/components/app/settings/settings-list";

/** The agent's name, tone, avatar and memory — its own screen, not a pop-up under the chat. */
export default function PersonalitySettingsScreen() {
  return (
    <SettingsScreenBody>
      <PersonalityEditor />
    </SettingsScreenBody>
  );
}

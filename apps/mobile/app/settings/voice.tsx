import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { VoiceSettings } from "@/components/app/settings/voice-settings";

/** The voice button mode and the dictation engine. */
export default function VoiceSettingsScreen() {
  return (
    <SettingsScreenBody>
      <VoiceSettings />
    </SettingsScreenBody>
  );
}

import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { SkillsSection } from "@/src/skills";

/** Skills the agent can load; the existing section, wrapped in the screen's padding. */
export default function SkillsSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <SkillsSection />
    </SettingsScreenBody>
  );
}

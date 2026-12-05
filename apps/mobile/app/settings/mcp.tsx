import { SettingsScreenBody } from "@/components/app/settings/settings-list";
import { McpSection } from "@/src/mcp";

/** Custom tools from MCP servers; the existing section, wrapped in the screen's padding. */
export default function McpSettingsScreen() {
  return (
    <SettingsScreenBody maxWidth={640}>
      <McpSection />
    </SettingsScreenBody>
  );
}

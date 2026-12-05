import { useColorScheme } from "react-native";

/**
 * The theme tokens from global.css as hex, for the few places that need a colour in JS
 * (navigation theme, icon colours, status bar). Keep in step with global.css.
 */
export const palette = {
  light: {
    background: "#F8F8FA",
    foreground: "#111214",
    card: "#FFFFFF",
    primary: "#2D7FF9",
    primaryForeground: "#FFFFFF",
    muted: "#F0F1F4",
    mutedForeground: "#71717A",
    warm: "#FFEDDE",
    warmForeground: "#9A4814",
    destructive: "#DC2626",
    border: "#E4E4E7",
  },
  dark: {
    background: "#0B0B0D",
    foreground: "#F4F4F5",
    card: "#18181B",
    primary: "#5B97FF",
    primaryForeground: "#FFFFFF",
    muted: "#27272A",
    mutedForeground: "#A1A1AA",
    warm: "#3A2619",
    warmForeground: "#FFC496",
    destructive: "#F87171",
    border: "#27272A",
  },
};
export type Palette = typeof palette.light;

/**
 * The app's theme setting. shortcut: light only while old screens (hard-coded light colours) are
 * still in the app; switch to "system" once every screen draws with the theme tokens.
 */
export const THEME_MODE: "light" | "dark" | "system" = "light";

export function usePalette(): Palette & { dark: boolean } {
  const system = useColorScheme();
  // Follow the app's setting, not the raw system one: on web the system can be dark while the
  // CSS tokens are pinned to light.
  const dark = (THEME_MODE === "system" ? system : THEME_MODE) === "dark";
  return { ...(dark ? palette.dark : palette.light), dark };
}

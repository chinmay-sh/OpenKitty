import { useSyncExternalStore } from "react";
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
    primary: "#1E6AE0",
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
    // Dark text on the bright blue: white on it is below 3:1.
    primaryForeground: "#0B0B0D",
    muted: "#27272A",
    mutedForeground: "#A1A1AA",
    warm: "#3A2619",
    warmForeground: "#FFC496",
    destructive: "#F87171",
    border: "#27272A",
  },
};
export type Palette = typeof palette.light;

export type ThemeMode = "light" | "dark" | "system";
let mode: ThemeMode = "system";
const listeners = new Set<() => void>();
/** The app's theme setting (You -> Appearance); "system" follows the phone. */
export function setThemeMode(next: ThemeMode) {
  if (next === mode) return;
  mode = next;
  for (const listener of listeners) listener();
}
export function useThemeMode() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => mode,
    () => mode,
  );
}

export function usePalette(): Palette & { dark: boolean } {
  const system = useColorScheme();
  // Follow the app's setting, not only the raw system one, so "Light" or "Dark" in Appearance wins.
  const setting = useThemeMode();
  const dark = (setting === "system" ? system : setting) === "dark";
  return { ...(dark ? palette.dark : palette.light), dark };
}

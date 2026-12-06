import "../global.css";
import { GenerativeUIProvider } from "@copilotkit/react-native/generative-ui";
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { Stack } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Splash } from "@/components/app/splash";
import { ToastHost } from "@/components/app/toast-host";
import { GluestackUIProvider } from "@/components/ui/gluestack-ui-provider";
import { API_URL } from "@/src/api";
import { generativeUI } from "@/src/generative-ui";
import { loadPreference } from "@/src/session-store";
import { SessionProvider, useSession } from "@/src/state/session";
import { WorkspaceProvider } from "@/src/state/workspace-provider";
import { setThemeMode, usePalette, useThemeMode } from "@/src/theme/palette";

// A screen that throws while rendering shows an error with a retry instead of closing the app.
export { ErrorBoundary } from "expo-router";

export default function RootLayout() {
  const mode = useThemeMode();
  useEffect(() => {
    void loadPreference("theme").then((value) => {
      if (value === "light" || value === "dark" || value === "system") setThemeMode(value);
    });
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <GluestackUIProvider mode={mode}>
            <NavigationTheme>
              <SessionProvider>
                <Gate />
              </SessionProvider>
            </NavigationTheme>
          </GluestackUIProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function NavigationTheme({ children }: { children: ReactNode }) {
  const c = usePalette();
  const base = c.dark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: c.primary,
          background: c.background,
          card: c.background,
          text: c.foreground,
          border: c.border,
          notification: c.primary,
        },
      }}
    >
      <StatusBar style={c.dark ? "light" : "dark"} />
      {children}
    </ThemeProvider>
  );
}

/** Signed out: only the sign-in screen exists. Signed in: CopilotKit, the workspace and the app. */
function Gate() {
  const { token, ready, signOut } = useSession();
  if (!ready) return <Splash />;
  if (!token) return <Screens signedIn={false} />;
  return (
    <CopilotKitProvider
      runtimeUrl={`${API_URL}/api/copilotkit`}
      headers={{ Authorization: `Bearer ${token}` }}
    >
      {/* The catalog the agent can render in chat with render_ui. */}
      <GenerativeUIProvider ui={generativeUI}>
        <WorkspaceProvider
          token={token}
          onSignOut={signOut}
          splash={({ error, retry }) => <Splash error={error} onRetry={retry} />}
        >
          {({ toast, clearToast }) => (
            <>
              <Screens signedIn />
              <ToastHost message={toast} onDismiss={clearToast} />
            </>
          )}
        </WorkspaceProvider>
      </GenerativeUIProvider>
    </CopilotKitProvider>
  );
}

function Screens({ signedIn }: { signedIn: boolean }) {
  const c = usePalette();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.foreground,
        headerTitleStyle: { fontWeight: "600" },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: c.background },
      }}
    >
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="detail/[type]" options={{ title: "" }} />
        <Stack.Screen name="chats" options={{ title: "Chats" }} />
        <Stack.Screen name="files" options={{ title: "Documents" }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="plans" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="task/[id]" options={{ title: "Task" }} />
        <Stack.Screen name="activity" options={{ title: "Reviews & receipts" }} />
      </Stack.Protected>
    </Stack>
  );
}

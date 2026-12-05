import type { ReactNode } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";

/**
 * A scrolling page with a large title: tab roots and simple stack screens. `title` is left out on
 * stack screens, whose header already shows it.
 */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      contentContainerStyle={{
        paddingTop: title ? insets.top + 12 : 8,
        paddingBottom: 32,
        paddingHorizontal: 20,
        width: "100%",
        maxWidth: 760,
        alignSelf: "center",
      }}
    >
      {!!title && (
        <Text className="mb-5 text-3xl font-bold tracking-tight text-foreground">{title}</Text>
      )}
      {children}
    </KeyboardAwareScrollView>
  );
}

import { Button, ButtonText } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { Mascot } from "@/src/ui";

/** Shown while the app opens; with an error, says what went wrong and offers a retry. */
export function Splash({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  return (
    <VStack className="flex-1 items-center justify-center gap-5 bg-background px-8">
      <Mascot size={64} />
      {error ? (
        <>
          <Text className="text-center text-base text-destructive" accessibilityRole="alert">
            {error}
          </Text>
          {!!onRetry && (
            <Button variant="outline" onPress={onRetry} className="rounded-full px-6">
              <ButtonText>Try again</ButtonText>
            </Button>
          )}
        </>
      ) : (
        <>
          <Spinner className="text-primary" />
          <Text className="text-muted-foreground">Opening your workspace…</Text>
        </>
      )}
    </VStack>
  );
}

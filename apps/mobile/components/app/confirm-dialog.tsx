import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
} from "@/components/ui/alert-dialog";
import { Button, ButtonText } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

/** A yes/no question before something that can't be undone (delete, clear, sign out). */
export function ConfirmDialog({
  open,
  title,
  detail,
  confirm,
  destructive = true,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  detail?: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Extra content between the text and the buttons, such as an input. */
  children?: ReactNode;
}) {
  return (
    <AlertDialog isOpen={open} onClose={onCancel} useRNModal>
      <AlertDialogBackdrop />
      <AlertDialogContent>
        <AlertDialogHeader>
          <Text className="text-lg font-semibold text-foreground">{title}</Text>
        </AlertDialogHeader>
        <AlertDialogBody>
          {!!detail && <Text className="text-sm leading-5 text-muted-foreground">{detail}</Text>}
          {children}
        </AlertDialogBody>
        <AlertDialogFooter>
          <Button variant="outline" className="h-11 rounded-xl" onPress={onCancel}>
            <ButtonText>Cancel</ButtonText>
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            className="h-11 rounded-xl"
            onPress={onConfirm}
          >
            <ButtonText>{confirm}</ButtonText>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

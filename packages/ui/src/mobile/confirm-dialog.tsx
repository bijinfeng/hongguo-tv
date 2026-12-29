import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  type OpenChangeReason,
} from 'nsh-ui';
import { Text, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { useErrorToast } from '../error-toast';
import { mobileActionStyle } from './control-metrics';

/** A controlled dialog's requested state. */
export interface DialogChangeEvent {
  /** Whether the dialog remains open. */
  open: boolean;
  /** Native reason reported by the dialog. */
  reason: OpenChangeReason;
}

/** Asynchronous confirmation; initial focus belongs to the official AlertDialog. */
export interface ConfirmDialogProps {
  /** Controlled visibility. */
  open: boolean;
  /** The object and action being confirmed. */
  title: string;
  /** The real scope or consequence. */
  description: string;
  /** A precise commit verb. */
  confirmLabel: string;
  /** The safe action, Cancel by default. */
  cancelLabel?: string;
  /** Destructive commits use the shared danger treatment. */
  destructive?: boolean;
  /** Prevents duplicate commits while leaving cancellation available. */
  pending?: boolean;
  /** A relevant failure, preserved in the dialog. */
  error?: string;
  /** The owner updates its open value. */
  onOpenChange: (event: DialogChangeEvent) => void;
  /** Requested commitment; the dialog never closes optimistically. */
  onConfirm: () => void;
  /** Optional safe-action notification. */
  onCancel?: () => void;
  /** The surviving source to restore on close. */
  returnFocus?: () => void;
  /** Stable component selector. */
  testID?: string;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const toastErrors = useErrorToast(() => (props.open ? props.error : undefined));
  let cancel: ViewRef | undefined;
  return (
    <AlertDialog
      open={props.open}
      accessibilityLabel={props.title}
      onOpenChange={(event) => {
        props.onOpenChange(event);
        if (!event.open) props.onCancel?.();
      }}
      onOpen={() => cancel?.focus()}
      onClose={props.returnFocus}
    >
      <AlertDialogContent>
        <AlertDialogHeader testID={props.testID}>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <If when={!toastErrors && props.error}>
          <Text role='alert' class='text-destructive'>
            {props.error}
          </Text>
        </If>
        <AlertDialogFooter>
          <AlertDialogCancel
            style={mobileActionStyle()}
            testID={props.testID ? `${props.testID}-cancel` : undefined}
            ref={(ref) => {
              cancel = ref;
            }}
          >
            {props.cancelLabel ?? t('ui.action.cancel')}
          </AlertDialogCancel>
          <Button
            style={mobileActionStyle()}
            variant={props.destructive ? 'destructive' : 'default'}
            loading={props.pending}
            testID={props.testID ? `${props.testID}-confirm` : undefined}
            onPress={props.onConfirm}
            accessibilityLabel={props.confirmLabel}
          >
            {props.confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

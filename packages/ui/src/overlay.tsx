import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  AlertDialogCancel,
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  type OpenChangeReason,
  Button,
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from 'nsh-longbridge';
import { RemoteFocusScope } from './remote-focus-scope';
import { useErrorToast } from './error-toast';
import { Scroll, Text, View, cleanup, effect, type JSX, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Link as BaseLink, Toolbar as BaseToolbar, ToolbarGroup, ToolbarSeparator } from 'nsh/base';
import {
  controlMetrics,
  scrollFade,
  space,
  weight,
  focusRingClass,
  focusClass,
} from './foundation';

/** A controlled popup's requested state; the caller commits it before a later opening. */
export interface PopupChangeEvent {
  /** Whether the popup should remain open. */
  open: boolean;
  /** Native reason reported by the shared behavior primitive. */
  reason: OpenChangeReason;
}

/** A controlled dialog's requested state. */
export interface DialogChangeEvent {
  /** Whether the dialog remains open. */
  open: boolean;
  /** Native reason reported by the dialog. */
  reason: OpenChangeReason;
}

// Host dismissal and an owner's open=false both remove the native surface.
// Defer source recovery until the removal commit, cancelling stale reopen work.
function recoverSource(open: () => boolean, restore: () => void) {
  let wasOpen = false;
  let frame: number | undefined;
  effect(() => {
    const next = open();
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    if (wasOpen && !next) {
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!open()) restore();
      });
    }
    wasOpen = next;
  });
  cleanup(() => cancelAnimationFrame(frame));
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
        <RemoteFocusScope />
        <AlertDialogHeader testID={props.testID}>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <If when={!toastErrors && props.error}>
          <Text role="alert" class="text-destructive">
            {props.error}
          </Text>
        </If>
        <AlertDialogFooter>
          <AlertDialogCancel
            testID={props.testID ? `${props.testID}-cancel` : undefined}
            class={focusClass('action')}
            ref={(ref) => {
              cancel = ref;
            }}
          >
            {props.cancelLabel ?? t('ui.action.cancel')}
          </AlertDialogCancel>
          <Button
            variant={props.destructive ? 'destructive' : 'default'}
            loading={props.pending}
            testID={props.testID ? `${props.testID}-confirm` : undefined}
            class={focusClass('primary')}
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

/** A controlled right-side panel, with a single scrolling body. */
export interface SidePanelProps {
  /** Controlled visibility. */
  open: boolean;
  /** Visible and accessible heading. */
  title: string;
  /** Content in the panel's scroll region. */
  children?: JSX.Element;
  /** Persistent actions after the scroll region. */
  footer?: JSX.Element;
  /** The owner updates open when dismissed. */
  onOpenChange: (event: PopupChangeEvent) => void;
  /** Runs when the panel has appeared. */
  onOpen?: () => void;
  /** Runs when the panel has disappeared. */
  onClose?: () => void;
  /** Focuses the first appropriate target after the panel appears. */
  initialFocus?: () => void;
  /** Restores the caller's source after onClose. */
  returnFocus?: () => void;
  /** Stable component selector. */
  testID?: string;
}

/** An edge panel that preserves NSH's dismissal, focus boundary and reduced motion. */
export function SidePanel(props: SidePanelProps) {
  recoverSource(
    () => props.open,
    () => props.returnFocus?.(),
  );
  const cancel = () => props.onOpenChange({ open: false, reason: 'cancel' });
  return (
    <Sheet
      open={props.open}
      closeOnBackdropPress
      onOpenChange={props.onOpenChange}
      onOpen={() => {
        props.initialFocus?.();
        props.onOpen?.();
      }}
      onClose={() => {
        props.onClose?.();
        props.returnFocus?.();
      }}
    >
      {/* The official `Sheet` root draws nothing and forwards no host props, so the selector
          belongs on the panel the app can see. */}
      <SheetContent testID={props.testID} side="right" showCloseButton={false}>
        <RemoteFocusScope />
        <SheetHeader>
          <View class="flex-row items-center justify-between" style={{ gap: space('md') }}>
            <SheetTitle class="flex-1 min-w-0">{props.title}</SheetTitle>
            <Button
              variant="ghost"
              testID={props.testID ? `${props.testID}-close` : undefined}
              class={focusClass('icon')}
              onPress={cancel}
              iconOnly={true}
              accessibilityLabel={t('ui.action.close')}
              icon="x"
            ></Button>
          </View>
        </SheetHeader>
        <Scroll
          class="flex-1 min-h-0"
          fadingEdgeLength={scrollFade}
          contentStyle={{ gap: space('md'), padding: space('md') }}
        >
          {props.children}
        </Scroll>
        <If when={props.footer}>
          <SheetFooter>{props.footer}</SheetFooter>
        </If>
      </SheetContent>
    </Sheet>
  );
}

/** A set of related controls; their values and actions remain owned by the caller. */
export interface ActionBarProps {
  /** Accessible group name. */
  label: string;
  /** Disables every semantic toolbar item. */
  disabled?: boolean;
  /** Controls and optional ActionBarGroup / ActionBarSeparator. */
  children?: JSX.Element;
  /** Stable selector. */
  testID?: string;
}

/** One shared toolbar: native roving focus on desktop, host navigation on TV. */
export function ActionBar(props: ActionBarProps) {
  return (
    <BaseToolbar
      accessibilityLabel={props.label}
      disabled={props.disabled}
      testID={props.testID}
      class="flex-row flex-wrap items-center"
      style={{ gap: space('sm') }}
    >
      {props.children}
    </BaseToolbar>
  );
}

/** A labeled run of actions sharing the toolbar's keyboard boundary. */
export function ActionBarGroup(props: { label: string; children?: JSX.Element }) {
  return (
    <ToolbarGroup
      accessibilityLabel={props.label}
      class="flex-row items-center"
      style={{ gap: space('xs') }}
    >
      {props.children}
    </ToolbarGroup>
  );
}

/** A noninteractive line between meaningful action groups. */
export function ActionBarSeparator() {
  return <ToolbarSeparator class="w-px bg-border" style={{ height: space('lg') }} />;
}

/** One independently controlled disclosure, using the same accordion semantics. */
export interface DisclosureProps {
  /** Visible heading. */
  title: string;
  /** Controlled expanded state. */
  open: boolean;
  /** Disables its trigger. */
  disabled?: boolean;
  /** Expanded content. */
  children?: JSX.Element;
  /** Reports requested expanded state. */
  onOpenChange: (event: { open: boolean }) => void;
  /** Stable selector prefix. */
  testID?: string;
}

/** A single section, without a second expansion state machine. */
export function Disclosure(props: DisclosureProps) {
  return (
    <Accordion
      value={props.open ? ['section'] : []}
      onChange={({ value }) => props.onOpenChange({ open: value.includes('section') })}
      testID={props.testID}
    >
      <AccordionItem value="section" disabled={props.disabled}>
        <AccordionTrigger
          class={focusClass('row')}
          accessibilityLabel={props.title}
          testID={props.testID ? `${props.testID}-trigger` : undefined}
        >
          {props.title}
        </AccordionTrigger>
        <AccordionPanel accessibilityLabel={props.title}>{props.children}</AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}

/** An external resource; unavailable targets never accept activation. */
export interface LinkProps {
  /** The visible resource label. */
  label: string;
  /** A real URL; absent means unavailable. */
  href?: string;
  /** Explicit unavailable host or resource state. */
  disabled?: boolean;
  /** Native opening notification; opening remains the host's responsibility. */
  onOpen?: (event: { href: string }) => void;
  /** Stable selector. */
  testID?: string;
}

/** A true link, not a visual substitute for an application command. */
export function Link(props: LinkProps) {
  return (
    <BaseLink
      href={props.href}
      openWith="system"
      disabled={props.disabled || !props.href}
      accessibilityLabel={props.label}
      onOpen={props.onOpen}
      testID={props.testID}
      class={`group flex-row items-center ${focusClass('back') || focusRingClass(2)}`}
      style={{ minHeight: controlMetrics().height, borderRadius: controlMetrics().radius }}
    >
      <Text
        class={
          props.disabled || !props.href
            ? 'text-muted-foreground'
            : 'text-foreground underline group-hover:text-accent-foreground group-focus/tv-focus:text-background'
        }
        style={{
          fontSize: controlMetrics().fontSize,
          lineHeight: controlMetrics().lineHeight,
          fontWeight: weight.regular(),
        }}
      >
        {props.label}
      </Text>
    </BaseLink>
  );
}

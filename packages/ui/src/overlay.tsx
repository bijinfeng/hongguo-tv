import { Icon } from 'nsh-icon';
import {
  AlertDialogCancel,
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  type OpenChangeReason,
  Button,
} from 'nsh-longbridge';
import { ChevronDown } from 'nsh-icon-lucide';
import { bindModalEscape } from './modal-dismiss';
import { RemoteFocusScope } from './remote-focus-scope';
import { useErrorToast } from './error-toast';
import {
  Scroll,
  Text,
  View,
  cleanup,
  effect,
  reduceMotion,
  windowSize,
  type JSX,
  type ViewRef,
} from 'nsh';
import {
  Accordion as BaseAccordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  Link as BaseLink,
  Sheet as BaseSheet,
  Toolbar as BaseToolbar,
  ToolbarGroup,
  ToolbarSeparator,
} from 'nsh/base';
import { controlMetrics, space, weight, focusRingClass, tvFocusClass } from './foundation';

import { textLineHeight, textSize, textWeight } from './typography';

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
            class={tvFocusClass('action')}
            ref={(ref) => {
              cancel = ref;
            }}
          >
            {props.cancelLabel ?? '取消'}
          </AlertDialogCancel>
          <Button
            variant={props.destructive ? 'destructive' : 'default'}
            loading={props.pending}
            testID={props.testID ? `${props.testID}-confirm` : undefined}
            class={tvFocusClass('action')}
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
  bindModalEscape(() => props.open, cancel);
  return (
    <BaseSheet
      open={props.open}
      side="right"
      testID={props.testID}
      closeOnEscape={false}
      onCancel={cancel}
      closeOnBackdropPress
      closeOnSwipe={false}
      popupClass="bg-popover shadow-lg"
      popupStyle={{
        width: Math.min(440, windowSize().width),
        padding: space('xl'),
        gap: space('lg'),
      }}
      backdropClass="bg-cinema/40"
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
      <RemoteFocusScope />
      <View class="flex-row items-center justify-between" style={{ gap: space('md') }}>
        <Text
          role="header"
          class="flex-1 text-popover-foreground"
          style={{
            fontSize: textSize('section'),
            lineHeight: textLineHeight('section'),
            fontWeight: textWeight('section'),
          }}
        >
          {props.title}
        </Text>
        <Button
          variant="ghost"
          testID={props.testID ? `${props.testID}-close` : undefined}
          class={tvFocusClass('icon')}
          onPress={() => props.onOpenChange({ open: false, reason: 'cancel' })}
          iconOnly={true}
          accessibilityLabel="关闭"
          icon="x"
        ></Button>
      </View>
      <Scroll class="flex-1 min-h-0" contentStyle={{ gap: space('md'), padding: space('xs') }}>
        {props.children}
      </Scroll>
      <If when={props.footer}>{props.footer}</If>
    </BaseSheet>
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

/** A stable, controlled expandable section. */
export interface AccordionSection {
  /** Stable state identity, independent of translated title. */
  id: string;
  /** Visible section title. */
  title: string;
  /** Unavailable sections cannot be activated. */
  disabled?: boolean;
  /** Section content, retained while folded and excluded from focus. */
  content: JSX.Element;
}

/** The caller owns the expanded ids and content. */
export interface AccordionProps {
  /** Expanded section identities. */
  value: string[];
  /** Stable sections. */
  items: AccordionSection[];
  /** Allow several sections open, true by default. */
  multiple?: boolean;
  /** Disable section triggers. */
  disabled?: boolean;
  /** Reports requested expanded identities. */
  onChange: (event: { value: string[] }) => void;
  /** Stable selector prefix. */
  testID?: string;
}

/** Styled disclosure sections, keeping base heading, region and focus semantics. */
export function Accordion(props: AccordionProps) {
  return (
    <BaseAccordion
      value={props.value}
      multiple={props.multiple ?? true}
      disabled={props.disabled}
      onChange={props.onChange}
      testID={props.testID}
    >
      <Each of={props.items} key={(section) => section.id}>
        {(section) => (
          <AccordionItem
            value={section().id}
            disabled={section().disabled}
            class="border-b border-border"
          >
            <AccordionHeader level={3}>
              <AccordionTrigger
                accessibilityLabel={section().title}
                testID={props.testID ? `${props.testID}-${section().id}` : undefined}
                class={`group flex-row items-center justify-between hover:bg-muted active:bg-border ${focusRingClass(2)} disabled:bg-muted`}
                style={{
                  minHeight: controlMetrics().height,
                  paddingHorizontal: controlMetrics().paddingHorizontal,
                  gap: controlMetrics().gap,
                  borderRadius: controlMetrics().radius,
                }}
              >
                <Text
                  class="flex-1 text-foreground group-disabled:text-muted-foreground"
                  style={{
                    fontSize: controlMetrics().fontSize,
                    lineHeight: controlMetrics().lineHeight,
                    fontWeight: weight.strong(),
                  }}
                >
                  {section().title}
                </Text>
                <View
                  class={`group-aria-expanded:rotate-180 ${reduceMotion() ? '' : 'transition-transform duration-100'}`}
                >
                  <Icon
                    icon={ChevronDown}
                    size={controlMetrics().iconSize}
                    class="text-foreground"
                  />
                </View>
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel keepMounted reveal={false} accessibilityLabel={section().title}>
              <View
                style={{
                  gap: space('md'),
                  paddingHorizontal: controlMetrics().paddingHorizontal,
                  paddingTop: space('xs'),
                  paddingBottom: space('lg'),
                }}
              >
                {section().content}
              </View>
            </AccordionPanel>
          </AccordionItem>
        )}
      </Each>
    </BaseAccordion>
  );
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
      items={[
        { id: 'section', title: props.title, disabled: props.disabled, content: props.children },
      ]}
      onChange={({ value }) => props.onOpenChange({ open: value.includes('section') })}
      testID={props.testID}
    />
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
      class={`group flex-row items-center ${focusRingClass(2)}`}
      style={{ minHeight: controlMetrics().height, borderRadius: controlMetrics().radius }}
    >
      <Text
        class={
          props.disabled || !props.href
            ? 'text-muted-foreground'
            : 'text-foreground underline group-hover:text-accent-foreground'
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

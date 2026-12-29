import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  type IconName,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  Spinner,
} from 'nsh-ui';
import { type JSX, View } from 'nsh';
import { t } from 'nsh/i18n';
import { space } from '../foundation';
import { UiText } from '../display';
import { useErrorToast } from '../error-toast';
import { tvFocusClass } from './foundation';

/** Inline feedback retains the caller's result and its recovery action. */
export interface InlineStatusProps {
  message: string;
  status?: 'info' | 'loading' | 'success' | 'error';
  action?: { label: string; onPress: () => void };
  testID?: string;
}

/** Only a settled status that carries a mark draws one; a plain message keeps the text column. */
const statusIcon = (status?: InlineStatusProps['status']): IconName | undefined =>
  status === 'success' ? 'circle-check' : status === 'error' ? 'triangle-alert' : undefined;

/** Displays a readable state beside the relevant object, with an optional explicit recovery. */
export function InlineStatus(props: InlineStatusProps) {
  // A running task is a busy indicator rather than a notice: the official spinner keeps turning
  // with reduced motion and names itself for screen readers, which the alert's decorative icon
  // cannot express. It stands where the alert's icon would, so the state keeps one shape.
  const loading = () => props.status === 'loading';
  return (
    <Alert
      testID={props.testID}
      variant={props.status === 'error' ? 'destructive' : 'default'}
      role='summary'
      icon={statusIcon(props.status)}
    >
      <AlertDescription
        class={loading() ? 'flex-row items-center' : undefined}
        style={loading() ? { gap: space('sm') } : undefined}
      >
        <If when={loading()}>
          <Spinner size='md' />
        </If>
        {props.message}
      </AlertDescription>
      <If when={props.action}>
        <AlertAction>
          <Button
            class={tvFocusClass()}
            onPress={() => props.action?.onPress()}
            variant='ghost'
            accessibilityLabel={props.action!.label}
          >
            {props.action!.label}
          </Button>
        </AlertAction>
      </If>
    </Alert>
  );
}

/** Legacy message/retry props remain supported while callers adopt explicit title and detail. */
export interface NoticeProps {
  message: string;
  title?: string;
  error?: boolean;
  retry?: () => void;
  retryLabel?: string;
  retryTestID?: string;
  testID?: string;
  /** `cinema` pairs the notice with the dark playback surface it sits on. */
  tone?: 'page' | 'cinema';
}

/** An in-place notice keeps error copy and retry together; it never animates on value changes. */
export function Notice(props: NoticeProps) {
  const cinema = () => props.tone === 'cinema';
  const toastErrors = useErrorToast(
    () => (props.error ? props.message : undefined),
    () => ({ title: props.title, testID: props.testID ? `${props.testID}-toast` : undefined }),
  );
  const retry = () => (
    <Button
      class={tvFocusClass('primary')}
      testID={props.retryTestID}
      onPress={() => props.retry?.()}
      variant={cinema() || toastErrors ? 'ghost' : undefined}
      accessibilityLabel={props.retryLabel ?? t('ui.action.retry')}
    >
      {props.retryLabel ?? t('ui.action.retry')}
    </Button>
  );
  return (
    <If
      when={!toastErrors || !props.error}
      else={
        <If when={props.retry}>
          <View testID={props.testID} class='items-start shrink-0'>
            {retry()}
          </View>
        </If>
      }
    >
      <Alert
        testID={props.testID}
        variant={props.error ? 'destructive' : 'default'}
        role='summary'
        icon={props.error ? 'triangle-alert' : undefined}
        iconClass={cinema() && props.error ? 'text-destructive' : undefined}
        class={`shrink-0 min-w-0${cinema() ? ' bg-cinema-control text-cinema-foreground' : ''}`}
      >
        <If when={props.title}>
          <AlertTitle>{props.title}</AlertTitle>
        </If>
        <AlertDescription class={cinema() ? 'text-cinema-foreground' : undefined}>
          {props.message}
        </AlertDescription>
        <If when={props.retry}>
          <AlertAction>{retry()}</AlertAction>
        </If>
      </Alert>
    </If>
  );
}

/** A stable row frame; domain actions and data remain with its caller. */
export interface ResultRowProps {
  title: string;
  description?: string;
  leading?: JSX.Element;
  children?: JSX.Element;
  action?: { label: string; onPress: () => void };
  selected?: boolean;
  testID?: string;
}

/** Gives identity, copy and trailing actions consistent lanes without nesting press targets. */
export function ResultRow(props: ResultRowProps) {
  return (
    <Item
      testID={props.testID}
      size='md'
      class={props.selected ? 'bg-surface-selected' : 'bg-card'}
    >
      <If when={props.leading}>
        <ItemMedia>{props.leading}</ItemMedia>
      </If>
      <ItemContent>
        <ItemTitle>
          <UiText role='title' tone={props.selected ? 'selected' : 'default'}>
            {props.title}
          </UiText>
        </ItemTitle>
        <If when={props.description}>
          <ItemDescription class='line-clamp-none'>
            <UiText role='meta' tone={props.selected ? 'selected' : 'muted'}>
              {props.description}
            </UiText>
          </ItemDescription>
        </If>
      </ItemContent>
      <ItemActions class='flex-wrap'>
        {props.children}
        <If when={props.action}>
          <Button
            variant='outline'
            class={tvFocusClass()}
            onPress={() => props.action?.onPress()}
            accessibilityLabel={props.action!.label}
          >
            {props.action!.label}
          </Button>
        </If>
      </ItemActions>
    </Item>
  );
}

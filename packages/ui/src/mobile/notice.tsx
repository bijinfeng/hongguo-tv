import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from 'nsh-ui';
import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { useErrorToast } from '../error-toast';
import { mobileActionStyle } from './control-metrics';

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
      style={mobileActionStyle()}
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

import { tvFocusClass } from './foundation';
import { t } from 'nsh/i18n';
import { Select, type SelectRef } from 'nsh-ui';
import { type ChoiceListOption } from './choice-list';
import { Notice } from './display';
import { UiText } from '../display';

/** A group failure always carries the source name and an optional same-group recovery. */
export function ProviderNotice(props: {
  name: string;
  message: string;
  retry?: () => void;
  retryLabel?: string;
  retryTestID?: string;
  error?: boolean;
  testID?: string;
}) {
  return (
    <Notice
      error={props.error}
      message={t('ui.provider.notice', { name: props.name, message: props.message })}
      retry={props.retry}
      retryLabel={props.retryLabel}
      retryTestID={props.retryTestID}
      testID={props.testID}
    />
  );
}

export function ProviderFilter(props: {
  label?: string;
  value: string;
  items: ChoiceListOption[];
  onChange: (value: string) => void;
  testID?: string;
  /** Name the single source on provider pages instead of drawing a meaningless selector. */
  showSingle?: boolean;
  onSource?: (restore: () => void) => void;
  onNavigate?: () => void;
}) {
  let trigger: SelectRef | undefined;
  return (
    <>
      <If when={props.showSingle && props.items.length === 1}>
        <UiText
          role='meta'
          tone='muted'
          testID={props.testID ? `${props.testID}-source` : undefined}
        >
          {`${props.label ?? t('ui.provider.label')} · ${props.items[0]?.title ?? ''}`}
        </UiText>
      </If>
      <If when={props.items.length > 1}>
        <Select
          ref={(ref) => (trigger = ref)}
          accessibilityLabel={props.label ?? t('ui.provider.label')}
          value={props.value}
          items={props.items}
          testID={props.testID}
          triggerTestID={`${props.testID ?? 'provider'}-trigger`}
          triggerClass={tvFocusClass('chip')}
          itemClass={tvFocusClass('row')}
          renderValue={(entry) => (
            <UiText lines={1}>{`${props.label ?? t('ui.provider.label')} · ${entry.title}`}</UiText>
          )}
          onOpen={() => {
            props.onNavigate?.();
            props.onSource?.(() => trigger?.focus());
          }}
          onClose={() => trigger?.focus()}
          onChange={({ value }) => {
            if (value !== null) {
              props.onNavigate?.();
              props.onChange(value);
            }
          }}
        />
      </If>
    </>
  );
}

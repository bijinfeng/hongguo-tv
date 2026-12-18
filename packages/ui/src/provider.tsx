import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { ChoiceList, type ChoiceListOption } from './choice-list';
import { Notice, UiText } from './display';
import { space } from './foundation';

/** A source's readable name, never a route ID or a color-only marker. */
export function ProviderBadge(props: { name: string; testID?: string }) {
  return (
    <View
      testID={props.testID}
      accessibilityLabel={t('ui.provider.badgeLabel', { name: props.name })}
      class="self-start rounded-full bg-muted"
      style={{ paddingHorizontal: space('sm'), paddingVertical: space('xxs') }}
    >
      <UiText role="meta" lines={1}>
        {props.name}
      </UiText>
    </View>
  );
}

/** One source filter, sharing the product's existing option focus and selection geometry. */
export function ProviderChoice(props: {
  label: string;
  value: string;
  items: ChoiceListOption[];
  onChange: (value: string) => void;
  testID?: string;
  target?: 'tv';
  onSource?: (restore: () => void) => void;
  onNavigate?: () => void;
}) {
  return (
    <ChoiceList
      label={props.label}
      value={props.value}
      items={props.items}
      onChange={props.onChange}
      testID={props.testID}
      target={props.target}
      onSource={props.onSource}
      onNavigate={props.onNavigate}
    />
  );
}

/** Names the source before its own result lane. */
export function ProviderGroupHeader(props: { name: string; detail?: string; testID?: string }) {
  return (
    <View
      testID={props.testID}
      class="flex-row flex-wrap items-center"
      style={{ gap: space('xs') }}
    >
      <ProviderBadge name={props.name} />
      <If when={props.detail}>
        <UiText role="meta" tone="muted">
          {props.detail}
        </UiText>
      </If>
    </View>
  );
}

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

/** One compact source row: a selector when choice is real, otherwise just the source name. */
export function ProviderFilter(props: {
  label?: string;
  value: string;
  items: ChoiceListOption[];
  onChange: (value: string) => void;
  target?: 'tv';
  testID?: string;
  onSource?: (restore: () => void) => void;
  onNavigate?: () => void;
}) {
  const name = () => props.items.find((item) => item.value === props.value)?.title ?? props.value;
  return (
    <If when={props.items.length > 0}>
      <If
        when={props.items.length > 1}
        else={<ProviderBadge name={name()} testID={`${props.testID ?? 'provider'}-badge`} />}
      >
        <View style={{ gap: space('xxs') }}>
          <UiText role="meta" tone="muted">
            {props.label ?? t('ui.provider.label')}
          </UiText>
          <ProviderChoice
            label={props.label ?? t('ui.provider.label')}
            value={props.value}
            items={props.items}
            onChange={props.onChange}
            target={props.target}
            testID={props.testID}
            onSource={props.onSource}
            onNavigate={props.onNavigate}
          />
        </View>
      </If>
    </If>
  );
}

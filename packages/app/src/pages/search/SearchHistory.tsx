import { Text, View, signal } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import {
  ConfirmDialog,
  Controls,
  Notice,
  UiText,
  space,
  textLineHeight,
  textSize,
  tvFocusClass,
} from '@hongguo/ui';

import type { Store } from '../../store';

/** Recent terms retain their existing persistence owner and explicit clear scope. */
export function SearchHistory(props: { store: Store; target?: 'desktop' | 'tv' }) {
  const confirmClear = signal(false);
  const desktop = () => (props.target ?? props.store.target) === 'desktop';
  return (
    <View style={{ gap: space('sm') }}>
      <If when={!props.store.query()}>
        <View
          class={
            desktop() && props.store.recent.items().length
              ? 'rounded-xl bg-surface-subtle'
              : undefined
          }
          style={{
            gap: space('sm'),
            ...(desktop() && props.store.recent.items().length
              ? { paddingHorizontal: space('md'), paddingVertical: space('sm') }
              : {}),
          }}
        >
          <View class="flex-row items-center justify-between">
            <UiText role="section">{t('search.history.title')}</UiText>
            <If when={props.store.recent.items().length}>
              <Button
                testID="clear-recent-searches"

                variant="ghost"
                size="sm"
                class={desktop() ? undefined : tvFocusClass('action')}
                disabled={props.store.recent.saving()}
                onPress={() => confirmClear.set(true)}
                accessibilityLabel={t('search.history.clear')}
              >
                {t('search.history.clear')}
              </Button>
            </If>
          </View>
          <Controls label={t('search.history.title')}>
            <Each of={props.store.recent.items()} key={(term) => term}>
              {(term) => (
                <Button
                  variant={desktop() ? 'secondary' : 'outline'}
                  class={desktop() ? undefined : tvFocusClass('chip')}

                  testID={`recent-search-${term()}`}
                  size="sm"

                  onPress={() => {
                    props.store.setSearchDraft(term());
                    props.store.submit();
                  }}
                  accessibilityLabel={term()}
                >
                  {(Array.from(term()).length > 18
                    ? Array.from(term()).slice(0, 18).join('') + '…'
                    : term()) ?? term()}
                </Button>
              )}
            </Each>
          </Controls>
          <If when={props.store.recent.loading() && !props.store.recent.ready()}>
            <Text class="text-base text-muted-foreground">{t('search.loading')}</Text>
          </If>
          <If when={props.store.recent.ready() && !props.store.recent.items().length}>
            <Text
              class="text-muted-foreground"
              style={{ fontSize: textSize('meta'), lineHeight: textLineHeight('meta') }}
            >
              {t('search.history.empty')}
            </Text>
          </If>
        </View>
      </If>
      <If when={props.store.recent.error()}>
        <Notice
          error
          message={props.store.recent.error()}
          retryLabel={props.store.recent.retryLabel()}
          retry={() => {
            void props.store.recent.retry();
          }}
        />
      </If>
      <ConfirmDialog
        testID="clear-recent-confirm"
        open={confirmClear()}
        title={t('search.history.clearTitle')}
        description={t('search.history.clearDescription')}
        destructive
        confirmLabel={t('search.history.clear')}
        pending={props.store.recent.clearing()}
        // Only a clear failure belongs in this dialog; a previous save error is not this action's.
        error={confirmClear() ? props.store.recent.clearError() : ''}
        onOpenChange={(event) => {
          if (!event.open) confirmClear.set(false);
        }}
        returnFocus={() => props.store.focusSearchInput()}
        onConfirm={() => {
          // Close once the write settles so a failure stays readable in the dialog's error slot.
          void props.store.recent.clear().then(() => {
            if (!props.store.recent.error()) {
              props.store.focusSearchInput();
              confirmClear.set(false);
            }
          });
        }}
      />
    </View>
  );
}

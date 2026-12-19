import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import {
  Notice,
  SourceFocus,
  space,
  tvFocusClass,
  UiText,
  useErrorToast,
} from '../../ui/src/index';
import { View, type ViewProps, type ViewRef } from 'nsh';
import type { BrowsePagination } from './browse-pagination';

/**
 * The one paging action: another page is waiting, and the reader appends it.
 *
 * Every page states the same three things the same way — the action's name, its busy label and
 * the reason a continuation failed — so the same gesture keeps its size, weight, wording and
 * trailing edge between pages. A page supplies only what it alone knows: that another page is
 * waiting, which request appends it, and which request retries the cursor that failed.
 *
 * The action remains in the list on both platforms. Desktop shows the failure in a toast.
 */
export interface LoadMoreProps {
  testID: string;
  /** Appends the next page of the collection on screen. */
  onLoadMore: () => void;
  /** Retries the cursor that failed; a store re-reads its first page when the selection changed. */
  onRetry: () => void;
  /** The append is in flight; the action waits in place and takes no second press. */
  pending: boolean;
  /** The answer on screen cannot page yet (it is being replaced); this press would do nothing. */
  disabled?: boolean;
  /** Why the last append failed; empty or absent when it did not. */
  error?: string;
  inlineError?: boolean;
  centered?: boolean;
  label?: string;
  noticeTestID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
  onFocusedRemoval?: () => void;
  buttonClass?: string;
  /** Layout-only additions; the action keeps its own spacing, alignment and control metrics. */
  style?: ViewProps['style'];
}

export function LoadMore(props: LoadMoreProps) {
  const toastErrors = useErrorToast(
    () => props.error,
    () => ({ testID: `${props.testID}-error-toast` }),
  );
  const inline = () => !toastErrors && !!props.inlineError && !!props.error;
  return (
    <View
      testID={`${props.testID}-layout`}
      class={`relative ${
        inline() && !props.centered
          ? 'flex-row items-center shrink-0'
          : props.centered
          ? 'items-center shrink-0'
          : 'items-end shrink-0'
      }`}
      style={{ gap: space('sm'), paddingHorizontal: space('xs'), ...props.style }}
    >
      <If when={!toastErrors && !!props.error}>
        <View class={inline() && !props.centered ? 'flex-1 min-w-0' : 'w-full'}>
          <Notice error message={props.error ?? ''} testID={props.noticeTestID} />
        </View>
      </If>
      <SourceFocus
        onRemoved={() => props.onFocusedRemoval?.()}
        render={(source) => (
          <Button
            ref={(node) => props.buttonRef?.(node)}
            class={props.buttonClass}
            testID={props.testID}
            disabled={props.disabled}
            variant='ghost'
            size='sm'
            onPress={() => {
              if (props.pending || props.disabled) return;
              if (props.error) props.onRetry();
              else props.onLoadMore();
            }}
            accessibilityLabel={props.error
              ? t('browse.loadMore.retry')
              : (props.label ?? t('browse.loadMore.more'))}
            onFocus={() => {
              source.onFocus();
              props.onFocus?.();
            }}
            onBlur={() => {
              source.onBlur();
            }}
            iconEnd='chevron-right'
          >
            {(props.pending ? t('browse.loadMore.loading') : undefined)
              ?? (props.error
                ? t('browse.loadMore.retry')
                : (props.label ?? t('browse.loadMore.more')))}
          </Button>
        )}
      />
      <View
        accessibilityLiveRegion='polite'
        accessibilityLabel={props.pending ? t('browse.loadMore.loading') : undefined}
        class='absolute overflow-hidden'
        style={{ width: 1, height: 1 }}
      >
        <View accessibilityElementsHidden>
          <UiText role='meta'>{props.pending ? t('browse.loadMore.loading') : ''}</UiText>
        </View>
      </View>
    </View>
  );
}

export function BrowsePaginationTail(props: {
  paging: BrowsePagination;
  testID: string;
  tv?: boolean;
  horizontal?: boolean;
  focusGuard: () => () => boolean;
}) {
  const action = () => {
    void props.paging.retry(props.focusGuard());
  };
  const showAction = () =>
    !!props.paging.error() || props.paging.needsAction() || props.paging.actionPending();
  return (
    <If when={showAction() || props.paging.waiting()}>
      <View
        class='justify-center'
        style={{
          width: props.horizontal ? 144 : '100%',
          height: props.horizontal ? '100%' : undefined,
          paddingVertical: space('sm'),
          paddingHorizontal: space('xs'),
        }}
      >
        <If
          when={showAction()}
          else={
            <View class='items-center' accessibilityLiveRegion='polite'>
              <UiText role='meta'>{t('browse.loadMore.loading')}</UiText>
            </View>
          }
        >
          <LoadMore
            centered
            testID={props.testID}
            buttonClass={props.tv ? tvFocusClass() : undefined}
            pending={props.paging.busy()}
            disabled={props.paging.busy()}
            error={props.paging.error()}
            onLoadMore={action}
            onRetry={action}
          />
        </If>
      </View>
    </If>
  );
}

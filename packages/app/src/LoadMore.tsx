import { SourceFocus, Button, Notice, space } from '@hongguo/ui';
import { View, type ViewProps, type ViewRef } from 'nsh';

/**
 * The one paging action: another page is waiting, and the reader appends it.
 *
 * Every page states the same three things the same way — the action's name, its busy label and
 * the reason a continuation failed — so the same gesture keeps its size, weight, wording and
 * trailing edge between pages. A page supplies only what it alone knows: that another page is
 * waiting, which request appends it, and which request retries the cursor that failed.
 *
 * The failure sits above the action that retries it and carries no recovery of its own: the cause
 * and its one retry stay one gesture. First loads and failed filter changes keep the page-level
 * `Notice`, so a failure is stated once, next to the thing that answers it.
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
  noticeTestID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
  onFocusedRemoval?: () => void;
  /** Layout-only additions; the action keeps its own spacing, alignment and control metrics. */
  style?: ViewProps['style'];
}

export function LoadMore(props: LoadMoreProps) {
  return (
    <View
      testID={`${props.testID}-layout`}
      class="items-end shrink-0"
      style={{ gap: space('sm'), paddingHorizontal: space('xs'), ...props.style }}
    >
      <If when={!!props.error}>
        <Notice error message={props.error ?? ''} testID={props.noticeTestID} />
      </If>
      <SourceFocus
        onRemoved={() => props.onFocusedRemoval?.()}
        render={(source) => (
          <Button
            ref={(node) => props.buttonRef?.(node)}

            testID={props.testID}
            // The name stays the action for screen readers; only the visible text reports the wait.

            loading={props.pending}
            disabled={props.disabled}
            variant="ghost"
            size="sm"

            onPress={() => {
              if (props.pending || props.disabled) return;
              if (props.error) props.onRetry();
              else props.onLoadMore();
            }}
            accessibilityLabel={props.error ? '重试加载更多' : '加载更多'}
            onFocus={() => {
              source.onFocus();
              props.onFocus?.();
            }}
            onBlur={() => {
              source.onBlur();
            }}
            icon="chevron-right"
          >
            {(props.pending ? '正在加载…' : undefined) ??
              (props.error ? '重试加载更多' : '加载更多')}
          </Button>
        )}
      />
    </View>
  );
}

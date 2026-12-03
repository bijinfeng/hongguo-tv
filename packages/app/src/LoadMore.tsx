import { View, type ViewProps, type ViewRef } from 'nsh';
import { ChevronRight } from 'nsh-icon-lucide';
import { Button, Notice, space } from '@hongguo/ui';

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
    <View class="items-end" style={{ gap: space('sm'), ...props.style }}>
      <If when={!!props.error}>
        <Notice error message={props.error ?? ''} testID={props.noticeTestID} />
      </If>
      <Button
        buttonRef={props.buttonRef}
        onFocus={props.onFocus}
        onFocusedRemoval={props.onFocusedRemoval}
        testID={props.testID}
        // The name stays the action for screen readers; only the visible text reports the wait.
        label={props.error ? '重试加载更多' : '加载更多'}
        displayLabel={props.pending ? '正在加载…' : undefined}
        // Keep the action focusable while it waits: making it disabled drops the remote's focus,
        // and the rebuilt idle/error action cannot reliably take it back. The press guard below
        // still refuses a second request.
        disabled={props.disabled}
        variant="quiet"
        size="sm"
        icon={ChevronRight}
        onPress={() => {
          if (props.pending || props.disabled) return;
          if (props.error) props.onRetry();
          else props.onLoadMore();
        }}
      />
    </View>
  );
}

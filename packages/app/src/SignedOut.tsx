import { View } from 'nsh';
import { Button, Surface, UiText, space } from '@hongguo/ui';
import type { ViewRef } from 'nsh';
import type { Store } from './store';

/**
 * The signed-out state of a personal page.
 *
 * These pages used to be a grey `Notice` strip plus a button on an otherwise blank page: nothing
 * said what the page was for, so at TV distance it read as a broken screen. `Notice` is the
 * component for a problem beside content that is still there; a page with no content at all needs
 * something to look at, so this is a `Surface` that states what the page will hold and offers the
 * one action that fills it.
 *
 * The copy names the concrete gesture (点「追更」) rather than an abstraction, because the reader
 * has not seen this page working yet and the label they will press on is the only thing that
 * connects the two.
 */
export function SignedOut(props: {
  store: Store;
  /** What this page holds, as a noun phrase: 追更, 预约, 更新提醒. */
  subject: string;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The login action's own selector; the block wraps it under a derived name so a suite that
   * addresses the action keeps working. */
  testID: string;
  buttonRef?: (ref: ViewRef) => void;
}) {
  return (
    <View class="self-start" style={{ maxWidth: 560 }}>
      <Surface testID={`${props.testID}-block`}>
        <View style={{ gap: space('md') }}>
          <View style={{ gap: space('xs') }}>
            <UiText role="title">{props.subject}需要登录</UiText>
            <UiText role="body" tone="muted">
              {props.benefit}
            </UiText>
          </View>
          <View class="self-start">
            <Button
              label="登录账号"
              primary
              testID={props.testID}
              buttonRef={props.buttonRef}
              onPress={() => {
                props.store.noteFocusIntent();
                props.store.accountPage();
                props.store.restoreFocus();
              }}
            />
          </View>
          <UiText role="meta" tone="muted">
            本机观看记录、收藏不受影响，退出后仍可查看。
          </UiText>
        </View>
      </Surface>
    </View>
  );
}

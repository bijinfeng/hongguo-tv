import { UiText, space } from '@hongguo/ui';
import { View, type JSX } from 'nsh';

/**
 * One desktop account section. Values and actions stay with the owning page.
 */
export function AccountCard(props: { title: string; testID?: string; children?: JSX.Element }) {
  return (
    <View
      testID={props.testID}
      class="rounded-xl bg-muted/30"
      style={{ padding: space('md'), gap: space('sm') }}
    >
      <UiText role="section">{props.title}</UiText>
      {props.children}
    </View>
  );
}

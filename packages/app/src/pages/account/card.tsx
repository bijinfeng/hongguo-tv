import { Card, CardContent, CardHeader, CardTitle } from '@hongguo/ui';
import { View, type JSX } from 'nsh';
import { space } from '@hongguo/ui';

/**
 * One account section using the official card anatomy.
 * Presentation only; values, rows and effects stay with the page or its controllers.
 */
export function AccountCard(props: {
  title?: string;
  /** Caller-owned layout classes; the card contributes surface, padding and radius. */
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  return (
    <Card testID={props.testID} class={props.class}>
      <If when={props.title}>
        <CardHeader>
          <CardTitle>{props.title}</CardTitle>
        </CardHeader>
      </If>
      <CardContent>
        <View style={{ gap: space('none') }}>{props.children}</View>
      </CardContent>
    </Card>
  );
}

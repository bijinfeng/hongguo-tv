import { type JSX, View } from 'nsh';
import { ChevronLeft } from 'nsh-icon-lucide';
import { MobileIconButton, MobileText } from '../../../ui/src/mobile';
import type { Store } from '../store';

/** Pushed-page top bar: plain back control + compact 17-point title. */
export function MobilePageHeader(props: {
  store: Store;
  title: string;
  testID: string;
  backTestID?: string;
  /** Optional trailing control (filters/options) kept in the top bar. */
  action?: JSX.Element;
}) {
  return (
    <View class='flex-row items-center' style={{ gap: 4, marginLeft: -12 }}>
      <MobileIconButton
        icon={ChevronLeft}
        label={props.store.backLabel()}
        variant='plain'
        size='md'
        testID={props.backTestID ?? `${props.testID}-back`}
        onPress={props.store.back}
      />
      <View class='flex-1 min-w-0'>
        <MobileText role='section' lines={1}>{props.title}</MobileText>
      </View>
      {props.action}
    </View>
  );
}

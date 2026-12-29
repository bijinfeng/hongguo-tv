import { type JSX, View } from 'nsh';
import { ChevronLeft } from 'nsh-icon-lucide';
import { MobileIconButton, MobileText } from '../../../ui/src/mobile';
import type { Store } from '../store';

/** Pushed-page top bar: plain back control + compact 17-point title. */
export function MobilePageHeader(props: {
  store: Store;
  /** Omit when the page body already renders the large title. */
  title?: string;
  testID: string;
  backTestID?: string;
  /** A retained page may not navigate while another route owns the surface. */
  active?: () => boolean;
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
        onPress={() => {
          if (props.active?.() !== false) props.store.back();
        }}
      />
      <View class='flex-1 min-w-0'>
        <If when={!!props.title}>
          <MobileText role='section' lines={1}>{props.title ?? ''}</MobileText>
        </If>
      </View>
      {props.action}
    </View>
  );
}

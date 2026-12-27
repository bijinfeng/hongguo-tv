import { t } from 'nsh/i18n';
import { MobileChoiceChips } from '../../../ui/src/mobile';

/** Mobile provider switcher: a single edge-to-edge row of choice chips. */
export function MobileProviderFilter(props: {
  value: string;
  items: readonly { value: string; title: string }[];
  onChange: (value: string) => void;
  testID?: string;
}) {
  return (
    <MobileChoiceChips
      singleRow
      bleed
      accessibilityLabel={t('ui.provider.label')}
      value={props.value}
      options={props.items.map((item) => ({
        value: item.value,
        label: item.title,
        testID: props.testID ? `${props.testID}-${item.value}` : undefined,
      }))}
      onChange={props.onChange}
      testID={props.testID}
    />
  );
}

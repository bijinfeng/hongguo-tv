import { context, token } from 'nsh';
import { Separator } from 'nsh-ui';
import { space } from './foundation';

/** Selects the appearance of desktop section surfaces and their rows. */
export const SettingsPanels = context(false);

/** Whether a section draws its own heading; a tab that already names it can leave it out. */
export const SettingsSectionHeadings = context(true);

/** A square divider placed directly between settings rows. */
export function SettingsDivider(props: { testID?: string }) {
  const panel = SettingsPanels();
  return (
    <Separator
      testID={props.testID}
      style={panel
        ? {
          backgroundColor: token('divider-subtle'),
          marginHorizontal: space('md'),
        }
        : undefined}
    />
  );
}

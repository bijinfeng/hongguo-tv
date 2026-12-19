import { SettingsDivider, space } from '../../../../ui/src/index';
import { SettingsContent as SharedSettingsContent } from '../../pages/settings/content';
import { SettingsAbout } from '../../pages/settings/about';
import { SettingsAppearance } from './appearance';
import { SettingsDiagnostics } from './diagnostics';
import { SettingsPlayback } from './playback';
import { SettingsUpdates, TvUpdateEntry, updateVersionText } from './updates';

import type {
  SettingsContentProps,
  SettingsSectionProps,
  SettingsSectionRenderers,
} from '../../pages/settings/content';

const tvSections: SettingsSectionRenderers = {
  appearance: (props: SettingsSectionProps) => <SettingsAppearance store={props.store} />,
  playback: (props: SettingsSectionProps) => <SettingsPlayback store={props.store} />,
  about: (props: SettingsSectionProps) => (
    <SettingsAbout
      updates={props.updates}
      versionText={props.updates ? updateVersionText(props.updates) : undefined}
      updateAction={props.updates ? <TvUpdateEntry store={props.store} /> : undefined}
    >
      <If when={!!props.updates}>
        <SettingsDivider />
        <SettingsUpdates store={props.store} />
      </If>
    </SettingsAbout>
  ),
  diagnostics: (props: SettingsSectionProps) => <SettingsDiagnostics store={props.store} />,
};

/** TV selects its remote controls while the shared content owns common panels and state wiring. */
export function SettingsContent(props: Omit<SettingsContentProps, 'sections' | 'sectionGap'>) {
  return <SharedSettingsContent {...props} sections={tvSections} sectionGap={space('xl')} />;
}

import { space } from '@hongguo/ui';
import { SettingsContent as SharedSettingsContent } from '../../pages/settings/content';
import { SettingsAppearance } from './appearance';
import { SettingsDiagnostics } from './diagnostics';
import { SettingsPlayback } from './playback';
import { SettingsUpdates } from './updates';

import type {
  SettingsContentProps,
  SettingsSectionProps,
  SettingsSectionRenderers,
} from '../../pages/settings/content';

const desktopSections: SettingsSectionRenderers = {
  appearance: (props: SettingsSectionProps) => <SettingsAppearance store={props.store} />,
  playback: (props: SettingsSectionProps) => <SettingsPlayback store={props.store} />,
  updates: (props: SettingsSectionProps) => (
    <SettingsUpdates store={props.store} updates={props.updates!} />
  ),
  diagnostics: (props: SettingsSectionProps) => <SettingsDiagnostics store={props.store} />,
};

/** Desktop selects its controls while the shared content owns common panels and state wiring. */
export function SettingsContent(props: Omit<SettingsContentProps, 'sections' | 'sectionGap'>) {
  return <SharedSettingsContent {...props} sections={desktopSections} sectionGap={space('lg')} />;
}

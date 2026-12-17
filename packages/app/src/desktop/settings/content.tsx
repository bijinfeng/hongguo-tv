import { SettingsDivider, space } from '@hongguo/ui';
import { SettingsContent as SharedSettingsContent } from '../../pages/settings/content';
import { SettingsAbout } from '../../pages/settings/about';
import { UpdateInlineActions } from '../../pages/updates/UpdateInline';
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
  about: (props: SettingsSectionProps) => (
    <SettingsAbout
      updates={props.updates}
      updateAction={
        props.updates ? (
          <UpdateInlineActions updates={props.updates} focusGuard={props.store.focusGuard} />
        ) : undefined
      }
    >
      <If when={!!props.updates}>
        <SettingsDivider />
        <SettingsUpdates store={props.store} updates={props.updates!} />
      </If>
    </SettingsAbout>
  ),
  diagnostics: (props: SettingsSectionProps) => <SettingsDiagnostics store={props.store} />,
};

/** Desktop selects its controls while the shared content owns common panels and state wiring. */
export function SettingsContent(props: Omit<SettingsContentProps, 'sections' | 'sectionGap'>) {
  return <SharedSettingsContent {...props} sections={desktopSections} sectionGap={space('lg')} />;
}

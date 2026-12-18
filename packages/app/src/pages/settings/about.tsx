import { appInfo, type JSX } from 'nsh';
import { t } from 'nsh/i18n';
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from 'nsh-longbridge';
import { SettingsRow, SettingsSection } from '@hongguo/ui';

import type { Updates } from '../../updates';

/** Build metadata is real; the product has no payment or promotion channels to point at. */
export function SettingsAbout(props: {
  updates?: Updates;
  versionText?: string;
  updateAction?: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <SettingsSection title={t('settings.about.title')} testID="settings-about">
      <SettingsRow
        label={appInfo().name || '红果短剧'}
        value={
          props.versionText ||
          props.updates?.version() ||
          appInfo().version ||
          t('settings.about.versionUnavailable')
        }
      >
        {props.updateAction}
      </SettingsRow>
      {props.children}
      <DescriptionList accessibilityLabel={t('settings.about.buildInfo')} class="py-3">
        <If when={appInfo().build !== null}>
          <DescriptionItem>
            <DescriptionTerm>{t('settings.about.build')}</DescriptionTerm>
            <DescriptionDetails>{String(appInfo().build)}</DescriptionDetails>
          </DescriptionItem>
        </If>
        <DescriptionItem>
          <DescriptionTerm>{t('settings.about.licenses')}</DescriptionTerm>
          <DescriptionDetails>MIT</DescriptionDetails>
        </DescriptionItem>
      </DescriptionList>
    </SettingsSection>
  );
}

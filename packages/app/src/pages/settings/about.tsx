import { appInfo, type JSX, openUrl, signal } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import {
  focusClass,
  SettingsDivider,
  SettingsRow,
  SettingsSection,
} from '../../../../ui/src/index';

import type { Updates } from '../../updates';

const websiteUrl = 'https://bijinfeng.github.io/hongguo-tv/';
const licenseUrl = 'https://github.com/bijinfeng/hongguo-tv/blob/master/LICENSE';
const communityUrl = 'https://github.com/bijinfeng/hongguo-tv';
const feedbackUrl = 'https://github.com/bijinfeng/hongguo-tv/issues';

/** One real product destination: its value is the link that opens outside the app. */
function AboutLinkRow(props: {
  rowTestID: string;
  openTestID: string;
  label: string;
  value: string;
  url: string;
}) {
  const failed = signal(false);
  const open = async () => {
    failed.set(false);
    try {
      if (!(await openUrl(props.url)).opened) failed.set(true);
    } catch {
      failed.set(true);
    }
  };
  return (
    <SettingsRow
      testID={props.rowTestID}
      label={props.label}
      error={failed() ? t('settings.about.openFailed') : undefined}
    >
      <Button
        variant='link'
        size='sm'
        class={focusClass()}
        labelClass='text-muted-foreground group-focus/tv-focus:text-background underline underline-offset-4'
        role='link'
        testID={props.openTestID}
        accessibilityLabel={props.value}
        accessibilityHint={t('settings.about.openLabel', { name: props.label })}
        onPress={() => void open()}
      >
        {props.value}
      </Button>
    </SettingsRow>
  );
}

/** Product version, update preference, license and the real website, community and feedback links. */
export function SettingsAbout(props: {
  updates?: Updates;
  versionText?: string;
  updateAction?: JSX.Element;
  /** Update preferences and inline facts sit between the version and website rows. */
  updateSettings?: JSX.Element;
}) {
  return (
    <SettingsSection title={t('settings.about.title')} testID='settings-about'>
      <SettingsRow
        testID='settings-about-version-row'
        label={appInfo().name || '红果短剧'}
        value={props.versionText
          || props.updates?.version()
          || appInfo().version
          || t('settings.about.versionUnavailable')}
      >
        {props.updateAction}
      </SettingsRow>
      <SettingsDivider testID='settings-about-version-divider' />
      <If when={!!props.updateSettings}>
        {props.updateSettings}
        <SettingsDivider testID='settings-about-updates-divider' />
      </If>
      <AboutLinkRow
        rowTestID='settings-about-website-row'
        openTestID='settings-about-website-open'
        label={t('settings.about.website')}
        value='bijinfeng.github.io/hongguo-tv'
        url={websiteUrl}
      />
      <SettingsDivider testID='settings-about-website-divider' />
      <AboutLinkRow
        rowTestID='settings-about-license-row'
        openTestID='settings-about-license-open'
        label={t('settings.about.licenses')}
        value='MIT'
        url={licenseUrl}
      />
      <SettingsDivider testID='settings-about-license-divider' />
      <AboutLinkRow
        rowTestID='settings-about-community-row'
        openTestID='settings-about-community-open'
        label={t('settings.about.community')}
        value='GitHub'
        url={communityUrl}
      />
      <SettingsDivider testID='settings-about-community-divider' />
      <AboutLinkRow
        rowTestID='settings-about-feedback-row'
        openTestID='settings-about-feedback-open'
        label={t('settings.about.feedback')}
        value='GitHub Issues'
        url={feedbackUrl}
      />
    </SettingsSection>
  );
}

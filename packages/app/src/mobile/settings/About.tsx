import { appInfo, openUrl, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { ExternalLink } from 'nsh-icon-lucide';
import { formatDownloadBytes } from '../../../../ui/src/index';
import {
  MobileButton,
  MobileCardGroup,
  mobileColor,
  MobileSettingRow,
  MobileSwitchRow,
  MobileText,
} from '../../../../ui/src/mobile';
import { isUpdateBusy, updateStatusCopy, updateTitles } from '../../updates-flow';
import { updatePrimaryAction } from '../update-actions';
import { SettingsGroupStack } from './common';
import type { Updates } from '../../updates';
import type { Store } from '../../store';

const websiteUrl = 'https://bijinfeng.github.io/hongguo-tv/';
const licenseUrl = 'https://github.com/bijinfeng/hongguo-tv/blob/master/LICENSE';
const communityUrl = 'https://github.com/bijinfeng/hongguo-tv';
const feedbackUrl = 'https://github.com/bijinfeng/hongguo-tv/issues';

const errorPhases = ['checkError', 'downloadError', 'saveError', 'installError'];

function inlineStatus(state: Updates): string {
  if (state.phase() === 'downloading') {
    const received = state.received();
    const total = state.total();
    const percentage = total && total > 0
      ? Math.min(100, Math.floor((received / total) * 100))
      : undefined;
    const progress = formatDownloadBytes(received, total);
    return percentage === undefined
      ? t('updates.status.downloadingProgress', { progress })
      : t('updates.status.downloadingPercent', { percentage, progress });
  }
  return updateStatusCopy(state);
}

function inlineAction(state: Updates) {
  if (state.phase() === 'downloading' && state.canCancel) {
    return {
      label: t('updates.action.cancelDownload'),
      variant: 'quiet' as const,
      run: (current: Updates) => current.cancel(),
    };
  }
  if (isUpdateBusy(state.phase())) return undefined;
  return updatePrimaryAction(state.phase());
}

function AboutLinkRow(props: {
  divided?: boolean;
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
    <View
      testID={props.rowTestID}
      style={{
        borderTopWidth: props.divided ? 1 : 0,
        borderColor: mobileColor('border'),
      }}
    >
      <MobileSettingRow
        label={props.label}
        value={props.value}
        testID={props.openTestID}
        onPress={() => void open()}
        trailing={<Icon icon={ExternalLink} size={16} class='text-muted-foreground' />}
      />
      <If when={failed()}>
        <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
          <MobileText role='caption' tone='accent'>
            {t('settings.about.openFailed')}
          </MobileText>
        </View>
      </If>
    </View>
  );
}

/** Mobile about page: app version, update action and external links as grouped rows. */
export function MobileAbout(props: { store: Store; updates?: Updates }) {
  const update = () => props.updates;
  const updateStatus = () => {
    const state = update();
    return state ? inlineStatus(state) : '';
  };
  const updateAction = () => {
    const state = update();
    return state ? inlineAction(state) : undefined;
  };
  const updateActionLabel = () => {
    const state = update();
    return updateAction()?.label ?? (state ? updateTitles[state.phase()] : '');
  };
  const updateActionTestID = () =>
    update()?.phase() === 'downloading' ? 'update-cancel-download' : 'navigation-primary-update';
  const showUpdateAction = () => {
    const state = update();
    return !!state && ((state.phase() === 'downloading' && state.canCancel)
      || !isUpdateBusy(state.phase()));
  };
  const runUpdateAction = () => {
    const state = update();
    const current = updateAction();
    if (state && current) current.run(state);
  };
  return (
    <SettingsGroupStack testID='settings-about'>
      <MobileCardGroup testID='settings-about-app-group'>
        <MobileSettingRow
          testID='settings-about-version-row'
          label={t('mobile.brand')}
          value={(() => {
            const version = update()?.version() || appInfo().version;
            return version && version !== '0.0.0'
              ? version
              : t('settings.about.versionUnavailable');
          })()}
        />
        <If when={!!update()}>
          <View testID='mobile-about-auto-update-row'>
            <MobileSwitchRow
              divided
              label={t('settings.updates.autoUpdate')}
              checked={props.store.settings.autoUpdate()}
              disabled={!props.store.settings.loaded()}
              onChange={(checked) => {
                void props.store.settings.setAutoUpdate(checked);
              }}
              testID='mobile-auto-update'
            />
          </View>
          <If when={props.store.settings.failedKey() === 'autoUpdate'}>
            <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
              <MobileText role='caption' tone='accent'>
                {props.store.settings.error() ?? ''}
              </MobileText>
            </View>
          </If>
          <View
            testID='mobile-about-update-row'
            style={{
              borderTopWidth: 1,
              borderColor: mobileColor('border'),
              paddingHorizontal: 14,
              paddingVertical: 12,
              gap: 10,
            }}
          >
            <MobileText
              role='caption'
              tone={update() && errorPhases.includes(update()!.phase()) ? 'accent' : 'muted'}
              testID='update-inline-status'
            >
              {updateStatus()}
            </MobileText>
            <If when={showUpdateAction()}>
              <MobileButton
                variant={updateAction()?.variant === 'primary' ? 'accent' : 'soft'}
                size='sm'
                label={updateActionLabel()}
                testID={updateActionTestID()}
                style={{ alignSelf: 'flex-start' }}
                onPress={runUpdateAction}
              />
            </If>
          </View>
        </If>
      </MobileCardGroup>

      <MobileCardGroup testID='settings-about-links-group'>
        <AboutLinkRow
          rowTestID='settings-about-website-row'
          openTestID='settings-about-website-open'
          label={t('settings.about.website')}
          value='bijinfeng.github.io/hongguo-tv'
          url={websiteUrl}
        />
        <AboutLinkRow
          divided
          rowTestID='settings-about-license-row'
          openTestID='settings-about-license-open'
          label={t('settings.about.licenses')}
          value='MIT'
          url={licenseUrl}
        />
        <AboutLinkRow
          divided
          rowTestID='settings-about-community-row'
          openTestID='settings-about-community-open'
          label={t('settings.about.community')}
          value='GitHub'
          url={communityUrl}
        />
        <AboutLinkRow
          divided
          rowTestID='settings-about-feedback-row'
          openTestID='settings-about-feedback-open'
          label={t('settings.about.feedback')}
          value='GitHub Issues'
          url={feedbackUrl}
        />
      </MobileCardGroup>
    </SettingsGroupStack>
  );
}

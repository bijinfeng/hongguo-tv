import { cleanup, effect, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Check, ChevronRight, Database, Languages, Server, ShieldCheck } from 'nsh-icon-lucide';
import { Select } from 'nsh-ui';
import {
  MOBILE_RADIUS,
  MobileCardGroup,
  mobileColor,
  MobileListRow,
  MobileMenuRow,
  MobileSegmented,
  MobileSettingRow,
  MobileSheet,
  MobileSwitchRow,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import {
  languageOptions,
  playbackQualityOptions,
  playbackRateOptions,
  playbackSeekStepOptions,
  type SettingsPanel,
  visibleSettingsPanels,
} from '../pages/settings/content';
import {
  defaultPreferences,
  PLAYBACK_SEEK_STEPS,
  type PlaybackAspect,
  type PlaybackQuality,
  type PlaybackRate,
  type PlaybackSeekStep,
  type ThemeMode,
} from '../settings';
import { MobileAbout } from './settings/About';
import { SettingsAccount } from './settings/Account';
import {
  SETTINGS_GROUP_GAP,
  SettingsGroup,
  SettingsGroupStack,
  SubpageHeader,
} from './settings/common';
import { MobileDiagnostics } from './settings/Diagnostics';
import { MobileLocalData } from './settings/LocalData';
import { MobileProviders } from './settings/Providers';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import type { Store } from '../store';
import type { Updates } from '../updates';

type Subpage = 'providers' | 'local-data' | 'diagnostics' | 'about';

const aspectLabel = (value: PlaybackAspect) =>
  value === 'original'
    ? t('mobile.player.aspect.original')
    : value === 'stretch'
    ? t('mobile.player.aspect.stretch')
    : t('mobile.player.aspect.cover');

export function Settings(props: {
  store: Store;
  updates?: Updates;
  initialPanel?: SettingsPanel;
  openLogin?: boolean;
  /** The owning route instance's guard; omitted only by isolated fixtures. */
  active?: () => boolean;
}) {
  const routeActive = () => props.active?.() !== false;
  const initialSubpage = props.initialPanel;
  const subpage = signal<Subpage | undefined>(
    initialSubpage === 'providers' || initialSubpage === 'local-data'
      || initialSubpage === 'diagnostics' || initialSubpage === 'about'
      ? initialSubpage
      : undefined,
  );
  const mainActive = () => routeActive() && !subpage();
  if (props.initialPanel === 'account') {
    return (
      <SettingsAccount
        store={props.store}
        updates={props.updates}
        openLogin={props.openLogin}
        active={() => routeActive() && props.initialPanel === 'account'}
      />
    );
  }
  cleanup(props.store.registerSettingsBack(() => {
    if (!routeActive() || !subpage()) return false;
    if (props.initialPanel === 'about') {
      props.store.navigate('mine');
      return true;
    }
    subpage.set(undefined);
    return true;
  }));
  const hasDiagnostics = visibleSettingsPanels().some((panel) => panel.id === 'diagnostics');
  const languageOpen = signal(false);
  const playbackOpen = signal(false);
  effect(() => {
    if (!mainActive()) languageOpen.set(false);
  });
  effect(() => {
    if (!mainActive()) playbackOpen.set(false);
  });
  const languageLabel = () =>
    languageOptions().find((option) => option.value === props.store.settings.language())?.label
      ?? t('settings.language.system');
  const main = (
    <>
      <PageScroll testID='settings-content' gap={SETTINGS_GROUP_GAP}>
        <MobilePageHeader store={props.store} title={t('settings.title')} testID='settings' />
        <If when={props.store.settings.error() && !props.store.settings.failedKey()}>
          <Notice
            error
            message={props.store.settings.error()}
            retry={props.store.settings.retry}
            testID='settings-save-error'
          />
        </If>
        <AppearanceGroup store={props.store} />
        <PlaybackGroup
          store={props.store}
          open={playbackOpen}
          onOpenChange={playbackOpen.set}
        />
        <SettingsGroup label={t('mobile.settings.general')} testID='settings-general-group'>
          <View testID='settings-language-row'>
            <MobileMenuRow
              icon={Languages}
              title={t('settings.language.label')}
              subtitle={t('mobile.settings.languageSub')}
              value={languageLabel()}
              accessibilityLabel={`${t('settings.language.label')} · ${languageLabel()}`}
              testID='settings-language'
              onPress={() => {
                props.store.noteFocusIntent();
                languageOpen.set(true);
              }}
            />
          </View>
          <MobileMenuRow
            icon={Server}
            title={t('settings.panel.providers')}
            subtitle={t('mobile.settings.providersSub')}
            divided
            testID='settings-providers'
            onPress={() => subpage.set('providers')}
          />
          <MobileMenuRow
            icon={Database}
            title={t('settings.panel.localData')}
            subtitle={t('mobile.settings.localDataSub')}
            divided
            testID='settings-local-data'
            onPress={() => subpage.set('local-data')}
          />
          <If when={hasDiagnostics}>
            <MobileMenuRow
              icon={ShieldCheck}
              title={t('settings.panel.diagnostics')}
              subtitle={t('mobile.settings.diagnosticsSub')}
              divided
              testID='settings-diagnostics'
              onPress={() => subpage.set('diagnostics')}
            />
          </If>
        </SettingsGroup>
      </PageScroll>
      <PlaybackMoreSheet
        store={props.store}
        open={playbackOpen}
        onOpenChange={playbackOpen.set}
      />
      <MobileSheet
        open={languageOpen()}
        onOpenChange={(open) => languageOpen.set(open)}
        title={t('settings.language.label')}
        closeLabel={t('ui.action.close')}
        testID='settings-language-sheet'
      >
        <MobileCardGroup>
          <Each of={languageOptions()} key={(option) => option.value}>
            {(option) => {
              const selected = () => props.store.settings.language() === option().value;
              return (
                <MobileListRow
                  divided={option().value !== 'system'}
                  hideChevron
                  title={option().label}
                  testID={`settings-language-${option().value}`}
                  trailing={selected()
                    ? <Icon icon={Check} size={18} class='text-accent-foreground' />
                    : undefined}
                  onPress={() => {
                    props.store.noteFocusIntent();
                    props.store.settings.setLanguage(option().value);
                    languageOpen.set(false);
                  }}
                />
              );
            }}
          </Each>
        </MobileCardGroup>
      </MobileSheet>
    </>
  );
  return (
    <If when={subpage()} else={main}>
      {(current) => (
        <SettingsSubpage
          store={props.store}
          updates={props.updates}
          subpage={current()}
          active={routeActive}
          onBack={() => {
            if (props.initialPanel === 'about') props.store.navigate('mine');
            else subpage.set(undefined);
          }}
        />
      )}
    </If>
  );
}

function SettingsSubpage(props: {
  store: Store;
  updates?: Updates;
  subpage: Subpage;
  active: () => boolean;
  onBack: () => void;
}) {
  const title = () => {
    switch (props.subpage) {
      case 'providers':
        return t('settings.panel.providers');
      case 'local-data':
        return t('settings.panel.localData');
      case 'diagnostics':
        return t('settings.panel.diagnostics');
      default:
        return t('settings.panel.about');
    }
  };
  return (
    <PageScroll testID='settings-content' gap={SETTINGS_GROUP_GAP}>
      <SubpageHeader title={title()} onBack={props.onBack} />
      <If when={props.subpage === 'providers'}>
        <MobileProviders
          store={props.store}
          active={() => props.active() && props.subpage === 'providers'}
        />
      </If>
      <If when={props.subpage === 'local-data'}>
        <MobileLocalData
          store={props.store}
          active={() => props.active() && props.subpage === 'local-data'}
        />
      </If>
      <If when={props.subpage === 'diagnostics'}>
        <MobileDiagnostics store={props.store} />
      </If>
      <If when={props.subpage === 'about'}>
        <MobileAbout store={props.store} updates={props.updates} />
      </If>
    </PageScroll>
  );
}

function StackRow(props: {
  testID?: string;
  divided?: boolean;
  children?: import('nsh').JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      style={{
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderTopWidth: props.divided ? 1 : 0,
        borderColor: mobileColor('border'),
      }}
    >
      {props.children}
    </View>
  );
}

function AppearanceGroup(props: { store: Store }) {
  const settings = props.store.settings;
  const rowError = (key: string) => settings.failedKey() === key ? settings.error() : undefined;
  return (
    <SettingsGroup label={t('mobile.settings.appearance')} testID='settings-appearance-group'>
      <StackRow testID='settings-theme-row'>
        <MobileText role='body' weight='semibold'>
          {t('mobile.settings.appearanceMode')}
        </MobileText>
        <MobileSegmented
          accessibilityLabel={t('mobile.settings.appearanceMode')}
          testID='settings-theme'
          value={settings.theme()}
          onChange={(value) => settings.setTheme(value as ThemeMode)}
          options={[
            {
              value: 'system',
              label: t('settings.theme.system'),
              testID: 'settings-theme-system',
            },
            { value: 'light', label: t('settings.theme.light'), testID: 'settings-theme-light' },
            { value: 'dark', label: t('settings.theme.dark'), testID: 'settings-theme-dark' },
          ]}
        />
        <If when={!!rowError('theme')}>
          <MobileText role='caption' tone='accent' testID='settings-theme-error'>
            {rowError('theme')}
          </MobileText>
        </If>
      </StackRow>
      <StackRow divided testID='settings-nav-style-row'>
        <View style={{ gap: 2 }}>
          <MobileText role='body' weight='semibold'>
            {t('mobile.settings.navStyle')}
          </MobileText>
          <MobileText role='caption' tone='muted'>
            {t('mobile.settings.navStyleSub')}
          </MobileText>
        </View>
        <MobileSegmented
          accessibilityLabel={t('mobile.settings.navStyle')}
          testID='settings-nav-style'
          value={settings.mobileNavStyle()}
          onChange={(value) =>
            settings.setMobileNavStyle(value === 'classic' ? 'classic' : 'glass')}
          options={[
            {
              value: 'glass',
              label: t('mobile.settings.glass'),
              testID: 'settings-nav-style-glass',
            },
            {
              value: 'classic',
              label: t('mobile.settings.classic'),
              testID: 'settings-nav-style-classic',
            },
          ]}
        />
        <If when={!!rowError('mobileNavStyle')}>
          <MobileText role='caption' tone='accent' testID='settings-nav-style-error'>
            {rowError('mobileNavStyle')}
          </MobileText>
        </If>
      </StackRow>
    </SettingsGroup>
  );
}

function PlaybackGroup(props: {
  store: Store;
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const settings = props.store.settings;
  return (
    <>
      <SettingsGroup label={t('mobile.settings.playback')} testID='settings-playback-group'>
        <View testID='settings-autoplay-row'>
          <MobileSwitchRow
            label={t('mobile.settings.autoplayNext')}
            checked={settings.autoplayNext()}
            disabled={!settings.loaded()}
            onChange={settings.setAutoplayNext}
            testID='settings-autoplay'
          />
        </View>
        <View testID='settings-autoplay-season-row'>
          <MobileSwitchRow
            divided
            label={t('mobile.settings.autoplayNextSeason')}
            checked={settings.autoplayNextSeason()}
            disabled={!settings.loaded()}
            onChange={settings.setAutoplayNextSeason}
            testID='settings-autoplay-season'
          />
        </View>
        <MobileSettingRow
          divided
          label={t('mobile.settings.defaultAspect')}
          value={aspectLabel(settings.defaultAspect())}
          testID='settings-aspect-row'
          onPress={() => props.onOpenChange(true)}
          trailing={<Icon icon={ChevronRight} size={16} class='text-muted-foreground' />}
        />
      </SettingsGroup>
      <If
        when={!props.open() && !!settings.failedKey() && settings.failedKey() !== 'theme'
          && settings.failedKey() !== 'mobileNavStyle'}
      >
        <Notice
          error
          message={settings.error() ?? ''}
          retry={settings.retry}
          testID='settings-playback-error'
        />
      </If>
    </>
  );
}

/** Sheet lives beside the scroll so its modal root never adds a gap between groups. */
function PlaybackMoreSheet(props: {
  store: Store;
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const settings = props.store.settings;
  return (
    <MobileSheet
      open={props.open()}
      onOpenChange={(open) => props.onOpenChange(open)}
      title={t('mobile.settings.playbackMore')}
      closeLabel={t('ui.action.close')}
      testID='settings-playback-sheet'
    >
      <SettingsGroupStack>
        <If
          when={props.open() && !!settings.failedKey() && settings.failedKey() !== 'theme'
            && settings.failedKey() !== 'mobileNavStyle'}
        >
          <Notice
            error
            message={settings.error() ?? ''}
            retry={settings.retry}
            testID='settings-playback-sheet-error'
          />
        </If>
        <View testID='settings-playback-aspect-group' style={{ gap: 8 }}>
          <MobileText role='caption' tone='muted' weight='semibold'>
            {t('mobile.settings.defaultAspect')}
          </MobileText>
          <MobileSegmented
            accessibilityLabel={t('mobile.settings.defaultAspect')}
            testID='settings-aspect-preference'
            value={settings.defaultAspect()}
            onChange={(value) =>
              settings.setDefaultAspect(
                value === 'cover' || value === 'stretch' ? value : 'original',
              )}
            options={[
              {
                value: 'original',
                label: t('mobile.player.aspect.original'),
                testID: 'settings-aspect-original',
              },
              {
                value: 'cover',
                label: t('mobile.player.aspect.cover'),
                testID: 'settings-aspect-cover',
              },
              {
                value: 'stretch',
                label: t('mobile.player.aspect.stretch'),
                testID: 'settings-aspect-stretch',
              },
            ]}
          />
        </View>
        <MobileCardGroup
          testID='settings-playback-options-group'
          style={{ borderRadius: MOBILE_RADIUS.card }}
        >
          <View testID='settings-remember-row'>
            <MobileSwitchRow
              label={t('settings.playback.rememberPosition')}
              checked={settings.rememberPosition()}
              disabled={!settings.loaded()}
              onChange={settings.setRememberPosition}
              testID='settings-remember'
            />
          </View>
          <View testID='settings-remember-volume-row'>
            <MobileSwitchRow
              divided
              label={t('settings.playback.rememberVolume')}
              checked={settings.rememberVolume()}
              disabled={!settings.loaded()}
              onChange={settings.setRememberVolume}
              testID='settings-remember-volume'
            />
          </View>
          <View testID='settings-seek-row'>
            <MobileSettingRow
              divided
              label={t('settings.playback.seekStep')}
              trailing={
                <Select
                  value={String(settings.seekStep())}
                  size='lg'
                  disabled={!settings.loaded()}
                  onChange={({ value }) => {
                    const step = Number(value) as PlaybackSeekStep;
                    settings.setSeekStep(
                      PLAYBACK_SEEK_STEPS.includes(step) ? step : defaultPreferences.seekStep,
                    );
                  }}
                  testID='settings-seek'
                  accessibilityLabel={t('settings.playback.seekStep')}
                  items={playbackSeekStepOptions().map((option) => ({
                    value: String(option.value),
                    title: option.label,
                  }))}
                />
              }
            />
          </View>
          <View testID='settings-quality-row'>
            <MobileSettingRow
              divided
              label={t('settings.playback.defaultQuality')}
              trailing={
                <Select
                  value={settings.defaultQuality()}
                  size='lg'
                  disabled={!settings.loaded()}
                  onChange={({ value }) =>
                    settings.setDefaultQuality((value as PlaybackQuality) ?? 'auto')}
                  testID='settings-quality'
                  accessibilityLabel={t('settings.playback.defaultQuality')}
                  items={playbackQualityOptions().map((option) => ({
                    value: option.value,
                    title: option.label,
                  }))}
                />
              }
            />
          </View>
          <View testID='settings-rate-row'>
            <MobileSettingRow
              divided
              label={t('settings.playback.defaultRate')}
              trailing={
                <Select
                  value={settings.defaultRate()}
                  size='lg'
                  disabled={!settings.loaded()}
                  onChange={({ value }) => settings.setDefaultRate((value as PlaybackRate) ?? '1')}
                  testID='settings-rate'
                  accessibilityLabel={t('settings.playback.defaultRate')}
                  items={playbackRateOptions().map((option) => ({
                    value: option.value,
                    title: option.label,
                  }))}
                />
              }
            />
          </View>
        </MobileCardGroup>
      </SettingsGroupStack>
    </MobileSheet>
  );
}

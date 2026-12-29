import { cleanup, effect, signal, untracked, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Database } from 'nsh-icon-lucide';
import { ConfirmDialog, Notice } from '../../../../ui/src/mobile';
import { MobileButton, MobileCardGroup, mobileColor, MobileText } from '../../../../ui/src/mobile';
import { createPlaybackCacheState, formatPlaybackCacheBytes } from '../../playback-cache';
import type { Store } from '../../store';

/** Mobile on-device data page: cache usage and the reset action as native grouped rows. */
export function MobileLocalData(props: { store: Store; active?: () => boolean }) {
  const settings = props.store.settings;
  const cache = createPlaybackCacheState();
  const confirm = signal(false);
  const pending = signal(false);
  const failed = signal(false);
  const active = () => props.active?.() !== false;
  let resetRevision = 0;
  let disposed = false;
  cleanup(() => {
    disposed = true;
    resetRevision++;
  });
  effect(() => {
    if (active()) return;
    resetRevision++;
    confirm.set(false);
  });
  effect(() => {
    untracked(() => void cache.refresh());
  });
  const cacheDescription = () => {
    if (cache.loading()) return t('settings.localData.cacheReading');
    const usage = cache.usage();
    if (!usage) return t('settings.localData.cacheUnavailable');
    const notice = cache.notice();
    if (notice) return notice;
    if (usage.used_bytes === 0) return t('settings.localData.cacheEmpty');
    if (usage.reclaimable_entries > 0) {
      return t('settings.localData.cacheReclaimable', { count: usage.reclaimable_entries });
    }
    return t('settings.localData.cacheInUse');
  };
  const cacheValue = () => {
    const usage = cache.usage();
    return usage ? formatPlaybackCacheBytes(usage.used_bytes) : '—';
  };
  const cacheAction = () => {
    if (cache.clearing()) return t('settings.localData.cacheClearing');
    return t('settings.localData.cacheClear');
  };
  const cacheError = () => cache.error() || undefined;
  const canClear = () => {
    const usage = cache.usage();
    return !!usage && usage.reclaimable_entries > 0 && !cache.clearing();
  };
  return (
    <View testID='settings-local-data-page' style={{ gap: 12 }}>
      <MobileCardGroup>
        <View testID='settings-cache-row' style={{ padding: 14, gap: 10 }}>
          <View class='flex-row items-center' style={{ gap: 12 }}>
            <View
              class='shrink-0 items-center justify-center'
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                backgroundColor: mobileColor('accent'),
              }}
            >
              <Icon icon={Database} size={18} class='text-accent-foreground' />
            </View>
            <View class='flex-1 min-w-0' style={{ gap: 2 }}>
              <MobileText role='body' weight='semibold'>
                {t('settings.localData.cacheTitle')}
              </MobileText>
              <MobileText role='caption' tone='muted'>{cacheDescription()}</MobileText>
            </View>
            <MobileText role='section' weight='bold'>{cacheValue()}</MobileText>
          </View>
          <If when={!!cacheError()}>
            <Notice
              error
              message={cacheError() ?? ''}
              retry={() => void cache.retry()}
              retryTestID='settings-cache-row-retry'
            />
          </If>
          <View class='flex-row justify-end'>
            <MobileButton
              variant='soft'
              size='sm'
              label={cacheAction()}
              testID='settings-cache-clear'
              disabled={!canClear()}
              loading={cache.clearing()}
              onPress={() => void cache.clear()}
            />
          </View>
        </View>

        <View
          testID='settings-local-data-row'
          style={{
            borderTopWidth: 1,
            borderColor: mobileColor('border'),
            padding: 14,
            gap: 10,
          }}
        >
          <View class='flex-row items-center' style={{ gap: 12 }}>
            <View class='flex-1 min-w-0' style={{ gap: 2 }}>
              <MobileText role='body' weight='semibold'>
                {t('mobile.settings.resetPreferences')}
              </MobileText>
              <MobileText role='caption' tone='muted'>
                {t('mobile.settings.resetPreferencesSub')}
              </MobileText>
            </View>
            <MobileButton
              variant='outline'
              size='sm'
              label={t('mobile.settings.resetPreferencesAction')}
              testID='settings-reset'
              disabled={settings.isDefault()}
              loading={pending()}
              onPress={() => {
                resetRevision++;
                failed.set(false);
                confirm.set(true);
              }}
            />
          </View>
        </View>
      </MobileCardGroup>

      <ConfirmDialog
        open={confirm()}
        testID='settings-reset-confirm'
        title={t('settings.localData.resetTitle')}
        description={t('settings.localData.resetDescription')}
        confirmLabel={t('settings.localData.reset')}
        pending={pending()}
        error={failed() ? settings.error() : undefined}
        onOpenChange={({ open }) => {
          resetRevision++;
          confirm.set(open);
        }}
        onConfirm={() => {
          if (!active() || pending()) return;
          const owner = resetRevision;
          pending.set(true);
          settings.reset();
          void settings.flush().then(() => {
            if (disposed) return;
            pending.set(false);
            if (owner !== resetRevision || !active()) return;
            const failure = settings.error();
            failed.set(!!failure);
            if (!failure) confirm.set(false);
          });
        }}
      />
    </View>
  );
}

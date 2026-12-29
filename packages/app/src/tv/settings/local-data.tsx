import { cleanup, effect, signal, untracked, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  ConfirmDialog,
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  tvFocusClass,
} from '../../../../ui/src/tv';
import { createPlaybackCacheState, formatPlaybackCacheBytes } from '../../playback-cache';

import type { Store } from '../../store';

export function SettingsLocalData(props: { store: Store; active?: () => boolean }) {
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
  let source: ViewRef | undefined;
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
    <SettingsSection title={t('settings.localData.title')}>
      <SettingsRow
        label={t('settings.localData.cacheTitle')}
        description={cacheDescription()}
        value={cacheValue()}
        error={cacheError()}
        onRetry={cacheError() ? () => void cache.retry() : undefined}
        testID='settings-cache-row'
      >
        <Button
          class={tvFocusClass()}
          variant='ghost'
          size='sm'
          testID='settings-cache-clear'
          disabled={!canClear()}
          onPress={() => void cache.clear()}
          accessibilityLabel={cacheAction()}
        >
          {cacheAction()}
        </Button>
      </SettingsRow>
      <SettingsDivider testID='settings-cache-divider' />
      <SettingsRow label={t('settings.localData.reset')} testID='settings-local-data-row'>
        <Button
          class={tvFocusClass()}
          variant='ghost'
          size='sm'
          testID='settings-reset'
          ref={(ref) => {
            source = ref;
          }}
          disabled={settings.isDefault()}
          onPress={() => {
            resetRevision++;
            failed.set(false);
            confirm.set(true);
          }}
          accessibilityLabel={t('settings.localData.reset')}
        >
          {t('settings.localData.reset')}
        </Button>
      </SettingsRow>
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
        returnFocus={() => {
          if (active() && !confirm()) source?.focus();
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
    </SettingsSection>
  );
}

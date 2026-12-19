import { signal } from 'nsh';
import { t } from 'nsh/i18n';
import type { Drama } from '../../core-client/src/index';
import type { Store } from './store';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';

/** Both detail layouts use the selected series and the store's durable membership. */
export function createDetailFavorite(
  store: Pick<
    Store,
    'account' | 'library' | 'favoriteOperation' | 'isFavorite' | 'setFavorite' | 'retryFavorite'
  >,
  summary: () => Drama | undefined,
  active: () => boolean,
) {
  const failure = signal<{ key: string; message: LocalizedText | undefined } | undefined>(
    undefined,
  );
  const scope = () =>
    JSON.stringify([store.library()?.owner_id ?? '', store.account()?.owner_epoch]);
  const key = () =>
    JSON.stringify([
      scope(),
      summary()?.provider_id ?? 'hongguo',
      summary()?.series_id,
      summary()?.content_type,
    ]);
  const enabled = () =>
    active()
    && !!summary()
    && summary()?.content_type !== '1003'
    && !!store.library()
    && !!store.account()
    && (store.account()?.owner_id ?? '') === (store.library()?.owner_id ?? '');
  const ownedOperation = () => {
    const job = store.favoriteOperation();
    return job?.ownerId === (store.library()?.owner_id ?? '')
        && job?.ownerEpoch === store.account()?.owner_epoch
      ? job
      : undefined;
  };
  const operation = () =>
    ownedOperation()?.seriesId === summary()?.series_id
      && (ownedOperation()?.providerId ?? 'hongguo') === (summary()?.provider_id ?? 'hongguo')
      ? ownedOperation()
      : undefined;
  const recovery = () =>
    operation() ?? (ownedOperation()?.status === 'unresolved' ? ownedOperation() : undefined);
  const unsettled = () => {
    const job = ownedOperation();
    return job?.status === 'pending' || job?.status === 'unresolved';
  };
  const failed = () => ['failed', 'unresolved'].includes(operation()?.status ?? '');
  const run = async (retry: boolean) => {
    if (!enabled()) return;
    const drama = summary()!;
    const job = recovery();
    if (retry ? !['failed', 'unresolved'].includes(job?.status ?? '') : unsettled() || failed()) {
      return;
    }
    const owned = key();
    failure.set(undefined);
    try {
      if (retry) await store.retryFavorite(job!.id);
      else await store.setFavorite(drama, !store.isFavorite(drama));
    } catch (cause) {
      if (active() && owned === key()) {
        failure.set({
          key: owned,
          message: errorMessage(cause, 'errors.operation.favoriteSaveRetry'),
        });
      }
    }
  };
  return {
    selected: () => !!summary() && store.isFavorite(summary()!),
    pending: () => operation()?.status === 'pending',
    disabled: () => !enabled() || unsettled() || failed(),
    retryable: () => enabled() && ['failed', 'unresolved'].includes(recovery()?.status ?? ''),
    retryLabel: () =>
      !operation() && recovery()?.status === 'unresolved'
        ? t('favorites.retry.confirmPrevious')
        : operation()?.status === 'unresolved'
        ? t('favorites.retry.confirmCurrent')
        : operation()?.value
        ? t('favorites.retry.favorite')
        : t('favorites.retry.unfavorite'),
    message: () => {
      const job = operation();
      const failedMessage = failed()
        ? (job?.errorText ? resolveText(job.errorText) : job?.error)
          || t('favorites.result.unconfirmed')
        : '';
      return (
        (failure()?.key === key() ? resolveText(failure()?.message) : '')
        || failedMessage
        || (!operation() && ownedOperation()?.status === 'unresolved'
          ? t('favorites.previous.unconfirmed')
          : '')
      );
    },
    press: () => run(false),
    retry: () => run(true),
  };
}

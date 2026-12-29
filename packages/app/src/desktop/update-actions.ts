import { t, type TranslationKey } from 'nsh/i18n';
import { type UpdateActionKind, updatePrimaryAction as updateActionPlan } from '../updates-flow';
import type { UpdatePhase } from '../updates';

const labels: Record<UpdateActionKind, TranslationKey> = {
  download: 'updates.action.downloadUpdate',
  downloadAgain: 'updates.action.downloadAgain',
  install: 'updates.action.prepareInstall',
  installAgain: 'updates.action.retryInstall',
  restart: 'updates.action.restartUpdate',
  permission: 'updates.action.openSettings',
  release: 'updates.action.openRelease',
  checkAgain: 'updates.action.checkAgain',
  retry: 'updates.action.retry',
  check: 'updates.action.checkForUpdates',
};

/** A restart-capable desktop host completes an explicit install in the same action. */
export function updatePrimaryAction(phase: UpdatePhase, restartable = false) {
  const action = updateActionPlan(phase);
  if (!action) return undefined;
  const label = restartable && (action.kind === 'install' || action.kind === 'installAgain')
    ? 'updates.action.installAndRestart'
    : labels[action.kind];
  return { ...action, label: t(label) };
}

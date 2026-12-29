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

/** The phone's grouped About row owns its action copy independently of desktop or TV controls. */
export function updatePrimaryAction(phase: UpdatePhase) {
  const action = updateActionPlan(phase);
  return action ? { ...action, label: t(labels[action.kind]) } : undefined;
}

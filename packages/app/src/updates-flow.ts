import { t } from 'nsh/i18n';
import type { AppUpdate, UpdatePhase, Updates } from './updates';

const phaseTitles: Record<UpdatePhase, () => string> = {
  initializing: () => t('updates.phase.initializing'),
  idle: () => t('updates.phase.idle'),
  checking: () => t('updates.phase.checking'),
  latest: () => t('updates.phase.latest'),
  available: () => t('updates.phase.available'),
  manual: () => t('updates.phase.manual'),
  downloading: () => t('updates.phase.downloading'),
  cancelling: () => t('updates.phase.cancelling'),
  ready: () => t('updates.phase.ready'),
  saving: () => t('updates.phase.saving'),
  staging: () => t('updates.phase.staging'),
  staged: () => t('updates.phase.staged'),
  interrupted: () => t('updates.phase.interrupted'),
  installing: () => t('updates.phase.installing'),
  permission: () => t('updates.phase.permission'),
  success: () => t('updates.phase.success'),
  checkError: () => t('updates.phase.checkError'),
  downloadError: () => t('updates.phase.downloadError'),
  saveError: () => t('updates.phase.saveError'),
  installError: () => t('updates.phase.installError'),
};

/**
 * One copy source for the update phases; the dialog, the settings row and the fixtures render
 * the same words instead of keeping per-surface state machines.
 */
export function updateTitle(phase: UpdatePhase): string {
  return phaseTitles[phase]();
}

/** Live map for existing callers: each entry resolves in the current language when read. */
export const updateTitles: Record<UpdatePhase, string> = {
  get initializing() {
    return updateTitle('initializing');
  },
  get idle() {
    return updateTitle('idle');
  },
  get checking() {
    return updateTitle('checking');
  },
  get latest() {
    return updateTitle('latest');
  },
  get available() {
    return updateTitle('available');
  },
  get manual() {
    return updateTitle('manual');
  },
  get downloading() {
    return updateTitle('downloading');
  },
  get cancelling() {
    return updateTitle('cancelling');
  },
  get ready() {
    return updateTitle('ready');
  },
  get saving() {
    return updateTitle('saving');
  },
  get staging() {
    return updateTitle('staging');
  },
  get staged() {
    return updateTitle('staged');
  },
  get interrupted() {
    return updateTitle('interrupted');
  },
  get installing() {
    return updateTitle('installing');
  },
  get permission() {
    return updateTitle('permission');
  },
  get success() {
    return updateTitle('success');
  },
  get checkError() {
    return updateTitle('checkError');
  },
  get downloadError() {
    return updateTitle('downloadError');
  },
  get saveError() {
    return updateTitle('saveError');
  },
  get installError() {
    return updateTitle('installError');
  },
};

/** Settings-row copy for the value column: the same facts in the row's phrasing. */
export function updateStatusCopy(state: Updates): string {
  const phase = state.phase();
  if (phase === 'initializing') return t('updates.phase.initializing');
  if (phase === 'checking') return t('updates.phase.checking');
  if (phase === 'latest') return t('updates.phase.latest');
  if (phase === 'available') {
    const version = state.update()?.version;
    return version
      ? t('updates.status.availableVersion', { version })
      : t('updates.status.available');
  }
  if (phase === 'downloading') return t('updates.phase.downloading');
  if (phase === 'cancelling') return t('updates.phase.cancelling');
  if (phase === 'ready') return t('updates.status.ready');
  if (phase === 'saving' || phase === 'staging') return t('updates.status.preparing');
  if (phase === 'staged') return t('updates.phase.staged');
  if (phase === 'installing') return t('updates.status.installing');
  if (phase === 'interrupted') return t('updates.phase.interrupted');
  if (phase === 'success') return t('updates.phase.success');
  if (phase === 'checkError') return t('updates.phase.checkError');
  if (phase === 'downloadError') return t('updates.phase.downloadError');
  if (phase === 'saveError') return t('updates.phase.saveError');
  if (phase === 'installError') return t('updates.status.installError');
  if (phase === 'permission') return t('updates.status.permission');
  if (phase === 'manual') return t('updates.status.manual');
  return t('updates.status.notChecked');
}

/** Phases where an operation is in flight and the primary action is unavailable. */
export const UPDATE_BUSY_PHASES: readonly UpdatePhase[] = [
  'initializing',
  'checking',
  'downloading',
  'cancelling',
  'saving',
  'staging',
  'installing',
];
export function isUpdateBusy(phase: UpdatePhase): boolean {
  return UPDATE_BUSY_PHASES.includes(phase);
}

export function updateSizeText(size: number): string {
  return `${(size / 1048576).toFixed(1)} MB`;
}

/** The checked candidate line: 新版本 x.y.z · size. */
export function updateCandidateLine(update: AppUpdate | undefined): string {
  if (!update) return '';
  return update.size
    ? t('updates.candidate.withSize', {
      version: update.version,
      size: updateSizeText(update.size),
    })
    : t('updates.candidate.withoutSize', { version: update.version });
}

export interface UpdatePrimaryAction {
  label: string;
  /** Quiet checks read as row actions; install and download carry the primary treatment. */
  variant: 'primary' | 'quiet';
  run: (state: Updates) => void;
}

/**
 * The stable primary action for a phase; `undefined` means an operation owns the button and it
 * renders the phase title disabled instead.
 */
export function updatePrimaryAction(
  phase: UpdatePhase,
  tv: boolean,
  restartable = false,
): UpdatePrimaryAction | undefined {
  switch (phase) {
    case 'available':
      return {
        label: t('updates.action.downloadUpdate'),
        variant: 'primary',
        run: (state) => void state.download(),
      };
    case 'downloadError':
      return {
        label: t('updates.action.downloadAgain'),
        variant: 'primary',
        run: (state) => void state.download(),
      };
    case 'ready':
      return {
        label: tv
          ? t('updates.action.installUpdate')
          : restartable
          ? t('updates.action.installAndRestart')
          : t('updates.action.prepareInstall'),
        variant: 'primary',
        run: (state) => void state.install(),
      };
    case 'installError':
    case 'saveError':
      return {
        label: tv
          ? t('updates.action.installAgain')
          : restartable
          ? t('updates.action.installAndRestart')
          : t('updates.action.retryInstall'),
        variant: 'primary',
        run: (state) => void state.install(),
      };
    case 'staged':
      return {
        label: t('updates.action.restartUpdate'),
        variant: 'primary',
        run: (state) => void state.restart(),
      };
    case 'permission':
      return {
        label: t('updates.action.openSettings'),
        variant: 'primary',
        run: (state) => void state.permission(),
      };
    case 'manual':
      return {
        label: t('updates.action.openRelease'),
        variant: 'primary',
        run: (state) => void state.openRelease(),
      };
    case 'success':
    case 'latest':
    case 'interrupted':
      return {
        label: t('updates.action.checkAgain'),
        variant: 'quiet',
        run: (state) => void state.check(),
      };
    case 'checkError':
      return {
        label: t('updates.action.retry'),
        variant: 'primary',
        run: (state) => void state.check(),
      };
    default:
      return isUpdateBusy(phase)
        ? undefined
        : {
          label: t('updates.action.checkForUpdates'),
          variant: 'quiet',
          run: (state) => void state.check(),
        };
  }
}

/** Phases that need the visitor to act; TV pops the dialog for these. */
export const UPDATE_PROMPT_PHASES: readonly UpdatePhase[] = ['available', 'ready', 'permission'];
export function canPromptUpdate(phase: UpdatePhase): boolean {
  return UPDATE_PROMPT_PHASES.includes(phase);
}

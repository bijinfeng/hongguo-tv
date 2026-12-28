import { cleanup, effect, signal, untracked } from 'nsh';
import type { TranslationKey } from 'nsh/i18n';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';
import type { UpdateContentTiming } from './settings';

export interface AppUpdate {
  version: string;
  notes?: string | null;
  size?: number;
  canInstall: boolean;
}
/** The last installed release, retained for the one-time announcement and later review. */
export interface UpdateAnnouncement {
  version: string;
  notes?: string | null;
  seen: boolean;
}
/** How a host finishes: immediately (`installing`), through the system, or as the app quits (`staged`). */
export type InstallState = 'installing' | 'permission' | 'ready' | 'success' | 'staged';
/** Hosts own downloads and installation; the app owns display state and user intent. */
export interface UpdateAdapter {
  initialize(): Promise<{
    version: string;
    supported: boolean;
    update?: AppUpdate;
    ready?: boolean;
    installed?: boolean;
    installing?: boolean;
    /** An earlier update never took effect; the receipt says which version was expected. */
    interrupted?: boolean;
    /** Persisted announcements are readable again after the one-time prompt is dismissed. */
    announcement?: UpdateAnnouncement;
  }>;
  check(): Promise<AppUpdate | null>;
  download(progress: (received: number, total?: number | null) => void): Promise<void>;
  /** Stage or install the checked candidate. `staged`: it lands when the app quits. */
  install(): Promise<InstallState>;
  /** Complete a staged update now by restarting; absent where `install` finishes alone. */
  restart?(): Promise<InstallState>;
  openRelease(): Promise<void>;
  cancel?(): void;
  openPermission?(): Promise<void>;
  installationState?(): Promise<InstallState>;
  markAnnouncementSeen?(version: string): Promise<void>;
  dispose?(): void;
}
export type UpdatePhase =
  | 'initializing'
  | 'idle'
  | 'checking'
  | 'latest'
  | 'available'
  | 'manual'
  | 'downloading'
  | 'cancelling'
  | 'ready'
  | 'saving'
  | 'staging'
  | 'staged'
  | 'interrupted'
  | 'installing'
  | 'permission'
  | 'success'
  | 'checkError'
  | 'downloadError'
  | 'saveError'
  | 'installError';

export interface UpdateOptions {
  /** Automatic updates are a saved preference; enabled versions download and install themselves. */
  autoUpdate?: () => boolean;
  /** Release notes appear before an update, after it, or never. */
  updateContentTiming?: () => UpdateContentTiming;
}

/** One controller per app root; navigating away never starts another operation. */
export function createUpdates(
  adapter: UpdateAdapter,
  prepare: () => Promise<void>,
  options: UpdateOptions = {},
) {
  const phase = signal<UpdatePhase>('initializing');
  const version = signal('');
  const update = signal<AppUpdate | undefined>(undefined);
  const received = signal(0);
  const total = signal<number | undefined>(undefined);
  const announcement = signal<UpdateAnnouncement | undefined>(undefined);
  const downloadCancelled = signal(false);
  const errorState = signal<LocalizedText | undefined>(undefined);
  let closed = false;
  let initialized = false;
  let busy = false;
  let cancelled = false;
  let autoDriving = false;
  let poll: ReturnType<typeof setTimeout> | undefined;
  const autoUpdateEnabled = () => !closed && (options.autoUpdate?.() ?? false);
  const contentTiming = (): UpdateContentTiming => options.updateContentTiming?.() ?? 'after';
  const failureCopy = (
    reason: unknown,
    fallback: TranslationKey = 'updates.error.generic',
    operation: TranslationKey = 'errors.operation.load',
  ): LocalizedText => {
    // Host details stay in console/diagnostics; only catalog copy reaches the UI.
    if (reason !== undefined && reason !== null) console.warn('Update operation failed:', reason);
    const mapped = errorMessage(reason, operation);
    return mapped && mapped.key !== 'errors.retry' ? mapped : text(fallback);
  };
  const fail = (
    state: UpdatePhase,
    reason: unknown,
    fallback: TranslationKey = 'updates.error.generic',
    operation?: TranslationKey,
  ) => {
    if (closed) return;
    errorState.set(failureCopy(reason, fallback, operation));
    phase.set(state);
  };
  const polling = () => {
    clearTimeout(poll);
    if (closed || !adapter.installationState || !['installing', 'permission'].includes(phase())) {
      return;
    }
    poll = setTimeout(async () => {
      try {
        const state = await adapter.installationState!();
        if (closed) return;
        phase.set(state);
        polling();
        if (state === 'ready' && autoUpdateEnabled()) void resumeAutoUpdate();
      } catch (reason) {
        fail('installError', reason, 'updates.error.installIncomplete');
      }
    }, 750);
  };
  const check = async () => {
    // A staged update is already promised; checking over it would offer a second candidate.
    if (
      closed
      || busy
      || ![
        'idle',
        'latest',
        'success',
        'available',
        'checkError',
        'downloadError',
        'interrupted',
      ].includes(phase())
    ) {
      return;
    }
    if (!initialized) {
      await initialize();
      if (closed || !initialized) return;
    }
    busy = true;
    downloadCancelled.set(false);
    errorState.set(undefined);
    phase.set('checking');
    try {
      const candidate = await adapter.check();
      if (closed) return;
      update.set(candidate ?? undefined);
      phase.set(candidate ? (candidate.canInstall ? 'available' : 'manual') : 'latest');
    } catch (reason) {
      fail('checkError', reason, 'updates.error.checkFailed');
    } finally {
      busy = false;
    }
    if (!closed && phase() === 'available' && autoUpdateEnabled()) void resumeAutoUpdate();
  };
  const download = async () => {
    if (closed || busy || !update() || !['available', 'downloadError'].includes(phase())) return;
    busy = true;
    cancelled = false;
    downloadCancelled.set(false);
    received.set(0);
    total.set(update()?.size);
    errorState.set(undefined);
    phase.set('downloading');
    let ownsProgress = true;
    try {
      await adapter.download((bytes, length) => {
        if (closed || cancelled || !ownsProgress) return;
        received.set(bytes);
        if (length != null) total.set(length);
      });
      if (!closed) phase.set(cancelled ? 'available' : 'ready'); // Host verifies before returning.
    } catch (reason) {
      if (cancelled) {
        if (!closed) phase.set('available');
      } else fail('downloadError', reason, 'updates.error.downloadFailed');
    } finally {
      ownsProgress = false;
      busy = false;
    }
    if (!closed && phase() === 'ready' && autoUpdateEnabled()) void resumeAutoUpdate();
  };
  /** Save what the user would lose, then let the host stage or install the candidate. */
  const install = async (auto = false) => {
    if (closed || busy || !['ready', 'saveError', 'installError'].includes(phase())) return;
    if (auto && !autoUpdateEnabled()) return;
    busy = true;
    errorState.set(undefined);
    phase.set('saving');
    try {
      await prepare();
    } catch (reason) {
      fail('saveError', reason, 'updates.error.saveFailed', 'errors.operation.progressSave');
      busy = false;
      return;
    }
    if (closed) {
      busy = false;
      return;
    }
    if (auto && !autoUpdateEnabled()) {
      busy = false;
      phase.set('ready');
      return;
    }
    phase.set('staging');
    let state: InstallState;
    try {
      state = await adapter.install();
    } catch (reason) {
      fail('installError', reason, 'updates.error.installFailed');
      busy = false;
      return;
    }
    if (closed) {
      busy = false;
      return;
    }
    phase.set(state);
    // A desktop install the user asked for finishes in the same click: stage, then restart.
    // Automatic runs stop at the staged update so the restart stays the user's decision.
    if (state === 'staged' && !auto && adapter.restart) {
      busy = false;
      await restart();
      return;
    }
    polling();
    busy = false;
  };
  /**
   * Drive the automatic path through download, save and install. A failure or cancellation
   * ends the run; a permission grant resumes it, and only an explicit user action restarts.
   */
  const resumeAutoUpdate = async () => {
    if (closed || autoDriving || busy || !autoUpdateEnabled()) return;
    autoDriving = true;
    try {
      let state = phase();
      if (state === 'idle' || state === 'checkError') {
        await check();
        if (!autoUpdateEnabled()) return;
        state = phase();
        if (state !== 'available') return;
      }
      if (state === 'available' || state === 'downloadError') {
        await download();
        if (!autoUpdateEnabled()) return;
        state = phase();
        if (state !== 'ready') return;
      }
      if (state === 'ready' || state === 'saveError' || state === 'installError') {
        await install(true);
      }
    } finally {
      autoDriving = false;
    }
  };
  /** A staged update still installs as the app quits; this only moves it earlier. */
  const restart = async () => {
    if (closed || busy || phase() !== 'staged' || !adapter.restart) return;
    busy = true;
    errorState.set(undefined);
    phase.set('installing');
    try {
      const state = await adapter.restart();
      if (!closed) {
        phase.set(state);
        polling();
      }
    } catch (reason) {
      // The staged update still lands on quit; only this early restart failed.
      fail('staged', reason, 'updates.error.restartFailed');
    } finally {
      busy = false;
    }
  };
  const initialize = async () => {
    try {
      if (busy || closed) return;
      busy = true;
      await Promise.resolve();
      if (closed) {
        busy = false;
        return;
      }
      phase.set('initializing');
      const initial = await adapter.initialize();
      initialized = true;
      busy = false;
      if (closed) return;
      version.set(initial.version);
      update.set(initial.update);
      announcement.set(
        initial.announcement?.version === initial.version ? initial.announcement : undefined,
      );
      phase.set(
        initial.installing
          ? 'installing'
          : initial.ready
          ? 'ready'
          : initial.installed
          ? 'success'
          : initial.interrupted
          ? 'interrupted'
          : initial.supported
          ? 'idle'
          : 'manual',
      );
      polling();
    } catch (reason) {
      busy = false;
      fail('checkError', reason, 'updates.error.serviceUnavailable');
    }
  };
  cleanup(() => {
    closed = true;
    clearTimeout(poll);
    adapter.dispose?.();
  });
  effect(() => {
    untracked(() => {
      void initialize().then(() => {
        // An interrupted update is shown as such until the user acts on it.
        if (autoUpdateEnabled() && ['idle', 'ready'].includes(phase())) void resumeAutoUpdate();
      });
    });
  });
  return {
    phase,
    version,
    update,
    received,
    total,
    error: () => resolveText(errorState()),
    announcement,
    downloadCancelled,
    canRestart: !!adapter.restart,
    check,
    download,
    install: () => install(false),
    restart,
    resumeAutoUpdate,
    async redownload() {
      if (closed || busy || phase() !== 'installError' || !update()) return;
      phase.set('available');
      await download();
    },
    canCancel: !!adapter.cancel,
    contentTiming,
    cancel() {
      if (phase() !== 'downloading' || !adapter.cancel) return;
      cancelled = true;
      downloadCancelled.set(true);
      phase.set('cancelling');
      adapter.cancel();
    },
    async reviewAnnouncement(version: string) {
      const current = announcement();
      if (!current || current.version !== version || current.seen) return;
      const reviewed = { ...current, seen: true };
      announcement.set(reviewed);
      try {
        await adapter.markAnnouncementSeen?.(version);
      } catch {
        if (!closed && announcement()?.version === version) announcement.set(current);
      }
    },
    async permission() {
      if (phase() !== 'permission' || !adapter.openPermission) return;
      try {
        await adapter.openPermission();
        polling();
      } catch (reason) {
        fail('installError', reason, 'updates.error.permissionSettings');
      }
    },
    async openRelease() {
      try {
        await adapter.openRelease();
      } catch (reason) {
        if (!closed) errorState.set(failureCopy(reason, 'updates.error.releasePage'));
      }
    },
  };
}
export type Updates = ReturnType<typeof createUpdates>;

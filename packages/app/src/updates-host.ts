import type { AppUpdate, InstallState, UpdateAnnouncement } from './updates';

/** The one-shot result a shell receipt can expose to the shared update controller. */
export type ShellReceipt = 'updated' | 'interrupted' | 'none';

/** Validate the native history before it becomes an app-visible announcement. */
export function parseStoredAnnouncement(
  raw: string,
  installedVersion: string,
): UpdateAnnouncement | undefined {
  try {
    const value = JSON.parse(raw) as Partial<UpdateAnnouncement> | null;
    if (
      !value
      || value.version !== installedVersion
      || typeof value.seen !== 'boolean'
      || (value.notes !== undefined
        && value.notes !== null
        && (typeof value.notes !== 'string' || value.notes.length > 16 * 1024))
    ) {
      return undefined;
    }
    return {
      version: value.version,
      seen: value.seen,
      ...(value.notes ? { notes: value.notes } : {}),
    };
  } catch {
    return undefined;
  }
}

/** Normalize the native shell's receipt without letting host values leak into app state. */
export function mapShellReceipt(receipt: unknown): ShellReceipt {
  return receipt === 'updated' || receipt === 'interrupted' ? receipt : 'none';
}

export interface AndroidUpdateInfo {
  version: string;
  build: number;
  freeBytes: number;
  permission: boolean;
  state: string;
  message: string;
}

export type AndroidInstallation =
  | { state: InstallState; awaitingPermission: boolean }
  | { state: 'installError'; awaitingPermission: false; message: string };

/**
 * Map one Android installer probe to the shared state machine. Permission is remembered only
 * while the install request is waiting for the system settings screen to take effect.
 */
export function mapAndroidInstallation(
  info: AndroidUpdateInfo,
  awaitingPermission: boolean,
): AndroidInstallation {
  if (awaitingPermission) {
    return info.permission
      ? { state: 'ready', awaitingPermission: false }
      : { state: 'permission', awaitingPermission: true };
  }
  if (info.state === 'success') return { state: 'success', awaitingPermission: false };
  if (info.state === 'installing') return { state: 'installing', awaitingPermission: false };
  // Host probe messages are opaque diagnostic detail; the controller maps failures to catalog copy.
  if (info.state === 'installError') {
    return {
      state: 'installError',
      awaitingPermission: false,
      message: info.message,
    };
  }
  return info.permission
    ? { state: 'ready', awaitingPermission: false }
    : { state: 'permission', awaitingPermission: true };
}

export interface AndroidUpdateSnapshot {
  ready: boolean;
  received: number;
  path?: string;
  manifest?: {
    version: string;
    notes?: string | null;
    platforms: { android: { size: number } };
  };
}

/** Convert a verified native snapshot into the target-neutral candidate record. */
export function snapshotCandidate(snapshot: AndroidUpdateSnapshot): AppUpdate | undefined {
  const manifest = snapshot.manifest;
  const size = manifest?.platforms?.android?.size;
  if (
    !manifest
    || typeof manifest.version !== 'string'
    || !manifest.version
    || typeof size !== 'number'
    || !Number.isSafeInteger(size)
    || size <= 0
  ) {
    return undefined;
  }
  const notes = typeof manifest.notes === 'string' && manifest.notes.trim()
    ? manifest.notes
    : undefined;
  return { version: manifest.version, size, canInstall: true, ...(notes ? { notes } : {}) };
}

const updateReserveBytes = 32 * 1024 * 1024;

/** Bytes needed for the APK and the installer's temporary copy. */
export function requiredUpdateBytes(size: number): number {
  return size * 2 + updateReserveBytes;
}

/** Reject malformed sizes and require space for both the download and installation copy. */
export function hasUpdateSpace(freeBytes: number, size: number): boolean {
  if (!Number.isSafeInteger(freeBytes) || !Number.isSafeInteger(size) || size <= 0) return false;
  const required = requiredUpdateBytes(size);
  return Number.isSafeInteger(required) && freeBytes >= required;
}

/** A closed adapter or an explicitly cancelled transfer must not publish more work. */
export function isUpdateCancelledOrClosed(closed: boolean, cancelled: boolean): boolean {
  return closed || cancelled;
}

/** Target-neutral public API. Product views are exported from ./desktop and ./tv. */
export type { AppProps } from './shared/AppRoot';
export type { BackContext, BackDecision, TargetPolicy } from './navigation-policy';
export type { NativeAppProps } from './NativeApp';
export type { UpdateAdapter, AppUpdate, InstallState, UpdateAnnouncement } from './updates';
export {
  hasUpdateSpace,
  isUpdateCancelledOrClosed,
  mapAndroidInstallation,
  mapShellReceipt,
  parseStoredAnnouncement,
  requiredUpdateBytes,
  snapshotCandidate,
} from './updates-host';
export type {
  AndroidInstallation,
  AndroidUpdateInfo,
  AndroidUpdateSnapshot,
  ShellReceipt,
} from './updates-host';
export {
  reportFailure,
  reportDiagnostic,
  diagnosticEvent,
  sanitizeDiagnosticText,
  diagnosticsAvailable,
  diagnosticsConsent,
} from './diagnostics';
export type { DiagnosticCategory, DiagnosticEvent } from './diagnostics';

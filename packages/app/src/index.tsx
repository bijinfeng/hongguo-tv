/** Target-neutral public API. Product views are exported from ./desktop and ./tv. */
export type { AppProps } from './shared/AppRoot';
export type { BackContext, BackDecision, TargetPolicy } from './navigation-policy';
export type { NativeAppProps } from './NativeApp';
export type { AppUpdate, InstallState, UpdateAdapter, UpdateAnnouncement } from './updates';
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
  diagnosticEvent,
  diagnosticsAvailable,
  diagnosticsConsent,
  reportDiagnostic,
  reportFailure,
  sanitizeDiagnosticText,
} from './diagnostics';
export type { DiagnosticCategory, DiagnosticEvent } from './diagnostics';

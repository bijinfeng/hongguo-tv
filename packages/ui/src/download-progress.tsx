import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { MediaProgress, UiText } from './display';
import { space } from './foundation';

/** Byte counts supplied by the updater; the component owns no download state. */
export interface DownloadProgressProps {
  received: number;
  total?: number;
  testID?: string;
}

const bytes = (value: number) => `${(value / 1048576).toFixed(1)} MB`;

/** Shared byte copy keeps the dialog and the compact row on one format. */
export function formatDownloadBytes(received: number, total?: number): string {
  return `${bytes(received)}${total ? ` / ${bytes(total)}` : ''}`;
}

/** Byte counts alone for rows that carry status and actions on the same line. */
export function DownloadProgressText(props: DownloadProgressProps) {
  return (
    <UiText role="numeric" tone="muted" testID={props.testID}>
      {formatDownloadBytes(props.received, props.total)}
    </UiText>
  );
}

/** Shares range and unknown-total motion with Progress; byte counts update in place. */
export function DownloadProgress(props: DownloadProgressProps) {
  return (
    <View style={{ gap: space('sm') }} testID={props.testID}>
      <MediaProgress
        accessibilityLabel={t('ui.download.progressLabel')}
        value={props.received}
        max={props.total}
        indeterminate={!props.total}
      />
      <DownloadProgressText received={props.received} total={props.total} />
    </View>
  );
}

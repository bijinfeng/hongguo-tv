import { RemoteFocusScope } from '../../../ui/src/tv';
import { announce, effect, Text, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from 'nsh-ui';
import { Button } from 'nsh-ui';
import { DownloadProgress, space, tvFocusClass, UiText } from '../../../ui/src/tv';
import { isUpdateBusy, updateCandidateLine, updateTitles } from '../updates-flow';
import { updatePrimaryAction } from './update-actions';
import { ReleaseNotes } from '../pages/updates/ReleaseNotes';

import type { Updates } from '../updates';

/**
 * The TV update flow in one dialog: status, progress, notes and the stable primary action.
 * Closing never cancels a running download; the update controller outlives the dialog.
 */
export function UpdateDialog(props: {
  updates: Updates;
  /** Controlled visibility; the owner commits close through `onClose`. */
  open: boolean;
  onClose: () => void;
}) {
  const state = props.updates;
  let primary: ViewRef | undefined;
  // While the primary is disabled the safe secondary action receives the initial focus.
  let secondary: ViewRef | undefined;
  effect(() => {
    if (props.open) announce(updateTitles[state.phase()]);
  });
  const busy = () => isUpdateBusy(state.phase());
  const action = () => updatePrimaryAction(state.phase());
  const label = () => action()?.label ?? updateTitles[state.phase()];
  return (
    <Dialog
      open={props.open}
      onOpenChange={(event) => {
        if (!event.open) props.onClose();
      }}
      accessibilityLabel={t('updates.dialog.label')}
      onOpen={() => {
        (() => {
          if (!busy()) primary?.focus();
          else secondary?.focus();
        })();
      }}
    >
      <DialogContent showCloseButton={true} closeClass={tvFocusClass('icon')}>
        <RemoteFocusScope />
        <DialogHeader testID='update-dialog'>
          <DialogTitle>
            <Text>{t('updates.dialog.label')}</Text>
          </DialogTitle>
        </DialogHeader>
        <UiText role='meta' tone='muted'>
          {state.version()
            ? t('updates.dialog.currentVersion', { version: state.version() })
            : t('updates.dialog.readingVersion')}
        </UiText>
        <View>
          <UiText testID='update-status' role='section'>
            {updateTitles[state.phase()]}
          </UiText>
        </View>
        <If when={state.phase() === 'available'}>
          <UiText testID='update-candidate' role='body'>
            {updateCandidateLine(state.update())}
          </UiText>
        </If>
        <If when={['downloading', 'cancelling'].includes(state.phase())}>
          <DownloadProgress received={state.received()} total={state.total()} />
        </If>
        <If when={state.error()}>
          <UiText role='body' tone='error'>
            {state.error()}
          </UiText>
        </If>
        <If when={state.phase() === 'permission'}>
          <UiText role='body' tone='muted'>
            {t('updates.dialog.permissionHint')}
          </UiText>
        </If>
        <If when={state.phase() === 'staged'}>
          <UiText role='body' tone='muted'>
            {t('updates.dialog.stagedHint')}
          </UiText>
        </If>
        <If when={state.phase() === 'interrupted'}>
          <UiText role='body' tone='muted'>
            {t('updates.dialog.interruptedHint')}
          </UiText>
        </If>
        <If when={state.update()?.notes}>
          <ReleaseNotes notes={state.update()?.notes} />
        </If>
        <DialogFooter>
          {
            <View class='flex-row flex-wrap justify-end' style={{ gap: space('sm') }}>
              <If when={state.canCancel && state.phase() === 'downloading'}>
                <Button
                  class={tvFocusClass()}
                  variant='ghost'
                  testID='update-cancel-download'
                  ref={(ref) => {
                    secondary = ref;
                  }}
                  onPress={state.cancel}
                  accessibilityLabel={t('updates.action.cancelDownload')}
                >
                  {t('updates.action.cancelDownload')}
                </Button>
              </If>
              <If when={state.phase() === 'installError' && state.update()}>
                <Button
                  class={tvFocusClass()}
                  variant='ghost'
                  testID='update-redownload'
                  ref={(ref) => {
                    secondary = ref;
                  }}
                  onPress={() => void state.redownload()}
                  accessibilityLabel={t('updates.action.downloadAgain')}
                >
                  {t('updates.action.downloadAgain')}
                </Button>
              </If>
              <If when={state.phase() === 'available'}>
                <Button
                  class={tvFocusClass()}
                  variant='ghost'
                  testID='update-later'
                  onPress={props.onClose}
                  accessibilityLabel={t('updates.action.later')}
                >
                  {t('updates.action.later')}
                </Button>
              </If>
              <View testID='focus-entry-update-primary'>
                <Button
                  class={tvFocusClass('primary')}
                  variant='default'
                  testID='navigation-primary-update'
                  ref={(ref) => {
                    primary = ref;
                  }}
                  disabled={busy()}
                  onPress={() => action()?.run(state)}
                  accessibilityLabel={label()}
                >
                  {label()}
                </Button>
              </View>
            </View>
          }
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

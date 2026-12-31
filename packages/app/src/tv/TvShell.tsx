import { cleanup, effect, type ImageAsset, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { BackHandler } from 'nsh/mobile';
import { ConfirmDialog, SafeFrame, tvSpace } from '../../../ui/src/tv';
import { UpdateDialog } from './UpdateDialog';
import { Pages } from './Pages';
import { TvHeader } from './TvHeader';
import { type LocalizedText, resolveText, text } from '../i18n';
import { tvInsets } from './layout';
import { canPromptUpdate } from '../updates-flow';
import { useTvPresentation } from './presentation';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** One page tree for the session: playback only changes chrome and safe-area presentation. */
export function TvShell(props: { store: Store; logoMark: ImageAsset; updates?: Updates }) {
  const presentation = useTvPresentation();
  const rootPage = () => props.store.nav.routes().at(-1)?.name === 'browse';
  const edgeToEdge = () => rootPage() && props.store.section() === 'home';
  const exiting = signal(false);
  const exitError = signal<LocalizedText | undefined>(undefined);
  // An actionable startup update prompts once, never over playback.
  effect(() => {
    if (!props.updates || presentation.updateDialogOpen()) return;
    if (!canPromptUpdate(props.updates.phase()) || props.store.playing()) return;
    presentation.promptUpdateDialog();
  });
  // The Web runtime does not expose native back listeners.
  if (typeof BackHandler?.on === 'function') {
    cleanup(BackHandler.on('press', () => {
      props.store.back();
      return true;
    }));
  }
  return (
    <View class='flex-1'>
      <SafeFrame insets={tvInsets()} edgeToEdge={edgeToEdge()} enabled={!props.store.playing()}>
        <If when={rootPage()}>
          <View
            style={{
              paddingBottom: tvSpace('page'),
              ...(edgeToEdge()
                ? { paddingLeft: tvInsets().left, paddingRight: tvInsets().right }
                : {}),
            }}
          >
            <TvHeader store={props.store} logoMark={props.logoMark} />
          </View>
        </If>
        <View class='flex-1 min-h-0'>
          <Pages store={props.store} updates={props.updates} />
        </View>
      </SafeFrame>
      <ConfirmDialog
        open={presentation.exitConfirmation()}
        title={t('shell.tvExit.title')}
        description={t('shell.tvExit.description')}
        confirmLabel={t('shell.tvExit.confirm')}
        testID='tv-exit-confirm'
        pending={exiting()}
        error={resolveText(exitError())}
        onOpenChange={({ open }) => {
          presentation.setExitConfirmation(open);
          if (!open) exitError.set(undefined);
        }}
        returnFocus={props.store.focusPrimary}
        onConfirm={() => {
          exiting.set(true);
          void props.store
            .prepareUpdate()
            .then(async () => {
              await props.store.settings.flush();
              if (props.store.settings.error()) throw new Error('设置未保存，请重试');
              BackHandler.exitApp();
            })
            .catch(() => exitError.set(text('shell.tvExit.saveFailed')))
            .finally(() => exiting.set(false));
        }}
      />
      <If when={props.updates}>
        {() => (
          <UpdateDialog
            updates={props.updates!}
            open={presentation.updateDialogOpen()}
            onClose={() => presentation.closeUpdateDialog()}
          />
        )}
      </If>
    </View>
  );
}

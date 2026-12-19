import { t } from 'nsh/i18n';
import { ConfirmDialog, Notice, space, UiText } from '../../../../ui/src/index';
import { type JSX, View } from 'nsh';

import type { AccountLibraryState } from '../../AccountLibrary';

/**
 * One desktop account section. Values and actions stay with the owning page.
 */
export function AccountCard(props: { title: string; testID?: string; children?: JSX.Element }) {
  return (
    <View
      testID={props.testID}
      class='rounded-xl bg-surface-subtle'
      style={{ padding: space('md'), gap: space('sm') }}
    >
      <UiText role='section'>{props.title}</UiText>
      {props.children}
    </View>
  );
}

/** Identical import feedback; each target decides where it sits in the library. */
export function AccountImportFeedback(props: { library: AccountLibraryState }) {
  const library = props.library;
  return (
    <>
      <If when={library.resultMessage()}>
        <Notice message={library.resultMessage()} />
      </If>
      <If when={library.reconciled()}>
        <Notice message={t('library.import.unconfirmed')} />
      </If>
    </>
  );
}

export function AccountLibraryFailure(props: { library: AccountLibraryState }) {
  const library = props.library;
  return (
    <If when={library.failureShown()}>
      <Notice error message={library.failure()} retry={library.retryFailure} />
    </If>
  );
}

/** One import confirmation for both layouts: safe by default, back to the surviving source. */
export function AccountImportDialog(props: { library: AccountLibraryState }) {
  const library = props.library;
  return (
    <ConfirmDialog
      open={library.importOpen()}
      title={t('library.import.confirmTitle')}
      description={library.importDescription()}
      confirmLabel={t('library.import.confirmAction')}
      cancelLabel={library.importing() ? t('library.action.close') : t('library.action.cancel')}
      pending={library.importing()}
      error={library.failure()}
      testID='account-import'
      onOpenChange={({ open }) => {
        if (!open) library.closeImport();
      }}
      onConfirm={library.importHistory}
      returnFocus={library.returnImportFocus}
    />
  );
}

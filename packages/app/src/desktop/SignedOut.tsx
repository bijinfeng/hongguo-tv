import { cleanup, effect, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { focusRingClass } from '../../../ui/src/desktop';
import { createPersonalPageFocus, personalAccountScope } from '../business-row';
import type { PersonalSubject } from '../SignedOut';
import type { Store } from '../store';

/** Desktop owns the login button, its source lifetime and the return focus anchor. */
export function SignedOutLogin(props: {
  store: Pick<Store, 'account' | 'accountLoginPage' | 'focusGuard' | 'noteFocusIntent'>;
  subject: PersonalSubject;
  active: boolean;
  entryRef: (ref: ViewRef) => void;
  size?: 'lg';
  /** A stable caller-owned tab/mode identity; changing it permanently expires an old source. */
  sourceContext?: () => unknown;
}) {
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.active,
    intent: props.store.focusGuard,
  });
  let context = props.sourceContext?.();
  let contextGeneration = 0;
  effect(() => {
    const next = props.sourceContext?.();
    if (next !== context) contextGeneration++;
    context = next;
  });
  let login: ViewRef | undefined;
  cleanup(() => {
    login = undefined;
  });
  return (
    <Button
      class={focusRingClass()}
      variant='outline'
      size={props.size}
      testID={`${props.subject}-login`}
      ref={(ref) => {
        login = ref;
        props.entryRef(ref);
      }}
      onPress={() => {
        if (!focus.active() || props.store.account()?.logged_in) return;
        props.store.noteFocusIntent();
        const source = focus.stamp();
        const sourceContext = props.sourceContext?.();
        const generation = contextGeneration;
        let returned = false;
        props.store.accountLoginPage(() => {
          if (
            returned || !focus.focusable() || !source.current()
            || generation !== contextGeneration || props.sourceContext?.() !== sourceContext
          ) return;
          returned = true;
          login?.focus();
        });
      }}
      accessibilityLabel={t('account.signInButton')}
    >
      {t('account.signInButton')}
    </Button>
  );
}

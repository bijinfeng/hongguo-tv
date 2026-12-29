import { signal, View } from 'nsh';
import { BackHandler, isAvailable } from 'nsh/mobile';
import { t } from 'nsh/i18n';
import { Compass, House, Library, UserRound } from 'nsh-icon-lucide';
import { Toaster } from 'nsh-ui';
import { ErrorToasts } from '../../../ui/src/index';
import { ConfirmDialog, MobileNavBar, MobileNavDock, MobileNavRail } from '../../../ui/src/mobile';
import { type MobileTab, mobileTab } from './navigation';
import { isLandscapePhone } from './layout';
import { useMobilePresentation } from './presentation';
import { Pages } from './Pages';
import type { Store } from '../store';
import type { Updates } from '../updates';

const destinations = [
  { value: 'home', label: 'mobile.tabs.home', icon: House },
  { value: 'discover', label: 'mobile.tabs.discover', icon: Compass },
  { value: 'library', label: 'mobile.tabs.library', icon: Library },
  { value: 'mine', label: 'mobile.tabs.mine', icon: UserRound },
] as const;

export function MobileShell(props: { store: Store; updates?: Updates }) {
  const presentation = useMobilePresentation();
  const exiting = signal(false);
  const exitError = signal<string | undefined>(undefined);
  const showNavigation = () =>
    !presentation.libraryManaging()
    && props.store.nav.routes().length === 1
    && ['home', 'discover', 'history', 'mine'].includes(props.store.section());
  const select = (value: MobileTab) => {
    props.store.noteFocusIntent();
    if (value === 'library') props.store.openLibrary('history');
    else props.store.navigate(value);
  };
  return (
    <ErrorToasts.Provider value={false}>
      <View class='flex-1 min-h-0 bg-background'>
        <Pages store={props.store} updates={props.updates} />
        <If when={showNavigation()}>
          <If
            when={isLandscapePhone()}
            else={
              <MobileNavDock testID='mobile-navigation'>
                <MobileNavBar
                  accessibilityLabel={t('mobile.navigation')}
                  style={props.store.settings.mobileNavStyle()}
                  value={mobileTab(props.store.section())}
                  onChange={(value) => select(value as MobileTab)}
                  itemTestID={(value) => `mobile-tab-${value}`}
                  items={destinations.map((item) => ({
                    value: item.value,
                    label: t(item.label),
                    icon: item.icon,
                  }))}
                />
              </MobileNavDock>
            }
          >
            <View
              testID='mobile-navigation'
              style={{
                pointerEvents: 'box-none',
                position: 'absolute',
                left: 0,
                bottom: 0,
                zIndex: 20,
                paddingLeft: `calc(env(safe-area-inset-left) + 14px)`,
                paddingBottom: `calc(env(safe-area-inset-bottom) + 16px)`,
              }}
            >
              <MobileNavRail
                testID='mobile-navigation-rail'
                accessibilityLabel={t('mobile.navigation')}
                style={props.store.settings.mobileNavStyle()}
                value={mobileTab(props.store.section())}
                onChange={(value) => select(value as MobileTab)}
                itemTestID={(value) => `mobile-tab-${value}`}
                items={destinations.map((item) => ({
                  value: item.value,
                  label: t(item.label),
                  icon: item.icon,
                }))}
              />
            </View>
          </If>
        </If>
      </View>
      <If when={isAvailable}>
        <ConfirmDialog
          open={presentation.exitConfirmation()}
          title={t('mobile.exit.title')}
          description={t('mobile.exit.description')}
          confirmLabel={t('mobile.exit.confirm')}
          testID='mobile-exit-confirm'
          pending={exiting()}
          error={exitError()}
          returnFocus={props.store.focusPrimary}
          onOpenChange={({ open }) => {
            presentation.setExitConfirmation(open);
            if (!open) exitError.set(undefined);
          }}
          onConfirm={() => {
            exiting.set(true);
            void props.store.prepareUpdate().then(async () => {
              await props.store.settings.flush();
              if (props.store.settings.error()) throw props.store.settings.error();
              BackHandler.exitApp();
            }).catch(() => exitError.set(t('mobile.exit.failed'))).finally(() =>
              exiting.set(false)
            );
          }}
        />
      </If>
      <Toaster />
    </ErrorToasts.Provider>
  );
}

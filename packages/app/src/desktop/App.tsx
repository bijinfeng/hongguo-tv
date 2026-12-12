import { View } from 'nsh';
import { AppRoot, type AppProps } from '../shared/AppRoot';
import { NativeApp as NativeRoot, type NativeAppProps } from '../NativeApp';
import { DesktopShell } from './DesktopShell';
import { desktopNavigationPolicy } from './navigation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      target="desktop"
      policy={desktopNavigationPolicy}
      render={(store, updates) => (
        <View
          testID="app-desktop"
          onTouchStartCapture={store.noteFocusIntent}
          class="flex-1 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        >
          <DesktopShell store={store} logoMark={props.logoMark} updates={updates} />
        </View>
      )}
    />
  );
}

export function NativeApp(props: NativeAppProps) {
  return <NativeRoot {...props} target="desktop" renderApp={(app) => <App {...app} />} />;
}

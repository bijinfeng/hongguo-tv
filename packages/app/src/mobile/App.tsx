import { View } from 'nsh';
import { isAvailable } from 'nsh/mobile';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import { NativeApp as NativeRoot, type NativeAppProps } from '../NativeApp';
import { MobileShell } from './shell';
import { createMobileNavigationPolicy } from './navigation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      target='mobile'
      policy={createMobileNavigationPolicy(isAvailable)}
      render={(store, updates) => (
        <View
          testID='app-mobile'
          onTouchStartCapture={store.noteFocusIntent}
          class='flex-1 min-h-0 bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]'
        >
          <MobileShell store={store} updates={updates} />
        </View>
      )}
    />
  );
}

export function NativeApp(props: NativeAppProps) {
  return <NativeRoot {...props} target='mobile' renderApp={(app) => <App {...app} />} />;
}

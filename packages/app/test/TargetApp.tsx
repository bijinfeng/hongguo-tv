import { App as DesktopApp, NativeApp as DesktopNativeApp } from '../src/desktop/App';
import { App as TvApp, NativeApp as TvNativeApp } from '../src/tv/App';
import { App as MobileApp, NativeApp as MobileNativeApp } from '../src/mobile/App';
import type { AppProps } from '../src/shared/AppRoot';
import type { NativeAppProps } from '../src/NativeApp';
import type { ProductTarget } from '../../ui/src/index';

/** Only fixtures and the interactive gallery select a product at runtime. */
export function App(props: AppProps & { target: ProductTarget }) {
  return (
    <If
      when={props.target === 'mobile'}
      else={
        <If when={props.target === 'tv'} else={<DesktopApp {...props} />}>
          <TvApp {...props} />
        </If>
      }
    >
      <MobileApp {...props} />
    </If>
  );
}

export function NativeApp(props: NativeAppProps & { target: ProductTarget }) {
  return (
    <If
      when={props.target === 'mobile'}
      else={
        <If when={props.target === 'tv'} else={<DesktopNativeApp {...props} />}>
          <TvNativeApp {...props} />
        </If>
      }
    >
      <MobileNativeApp {...props} />
    </If>
  );
}

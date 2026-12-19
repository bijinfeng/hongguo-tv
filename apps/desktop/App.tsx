import { mount } from 'nsh';
import { NativeApp } from '../../packages/app/src/desktop/index';
import { NativeCore } from 'hongguo-desktop/native';
import { desktopUpdates } from './updates';
import runtime from './runtime.generated.json';
import logoMark from './assets/hongguo-logo.png';

mount(() => (
  <NativeApp
    logoMark={logoMark}
    runtime={runtime}
    updates={desktopUpdates()}
    openCore={() => NativeCore.open()}
  />
));

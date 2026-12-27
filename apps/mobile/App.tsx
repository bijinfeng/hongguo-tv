import { mount } from 'nsh';
import { NativeCore } from 'hongguo-mobile/native';
import { NativeApp } from '../../packages/app/src/mobile/index';
import runtime from './runtime.generated.json';
import { mobileUpdates } from './updates';
import logoMark from './assets/hongguo-logo.png';

mount(() => (
  <NativeApp
    updates={mobileUpdates()}
    logoMark={logoMark}
    runtime={runtime}
    openCore={() => NativeCore.open()}
  />
));

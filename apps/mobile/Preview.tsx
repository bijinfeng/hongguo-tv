import { host, mount } from 'nsh';
import { App } from '../../packages/app/src/mobile/index';
import { NativeStartupFixture } from '../../packages/app/test/NativeStartup';
import { configureClient } from '../../packages/core-client/src/index';
import runtime from './runtime.generated.json';
import logoMark from './assets/hongguo-logo.png';

const preview = String(host?.params?.preview ?? '');
const previewRuntime: { mode: string; coreOrigin?: string } = runtime;
const coreOrigin = previewRuntime.coreOrigin;
if (preview !== 'native-startup') {
  if (previewRuntime.mode !== 'http-preview' || typeof coreOrigin !== 'string') {
    throw new Error('Mobile Preview requires an HTTP preview runtime');
  }
  configureClient(coreOrigin);
}
mount(() => {
  if (preview === 'native-startup') {
    return <NativeStartupFixture logoMark={logoMark} target='mobile' />;
  }
  return <App logoMark={logoMark} />;
});

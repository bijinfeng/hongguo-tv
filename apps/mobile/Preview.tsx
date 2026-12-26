import { mount } from 'nsh';
import { App } from '../../packages/app/src/mobile/index';
import { configureClient } from '../../packages/core-client/src/index';
import runtime from './runtime.generated.json';
import logoMark from './assets/hongguo-logo.png';

const previewRuntime: { mode: string; coreOrigin?: string } = runtime;
const coreOrigin = previewRuntime.coreOrigin;
if (previewRuntime.mode !== 'http-preview' || typeof coreOrigin !== 'string') {
  throw new Error('Mobile Preview requires an HTTP preview runtime');
}
configureClient(coreOrigin);
mount(() => <App logoMark={logoMark} />);

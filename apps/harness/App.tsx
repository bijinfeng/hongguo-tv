import { mount } from 'nsh';
import { App } from '../../packages/app/src/desktop/index';
import { configureClient } from '../../packages/core-client/src/index';
import runtime from './runtime.generated.json';
import logoMark from './assets/hongguo-logo.png';

configureClient(runtime.coreOrigin);
mount(() => <App logoMark={logoMark} />);

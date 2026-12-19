import { mount } from 'nsh';
import { App } from '../../packages/app/src/desktop/index';
import { configureClient } from '../../packages/core-client/src/index';
import logoMark from './assets/hongguo-logo.png';

// Explicit headless HTTP fixture; product packaging always uses App.tsx.
configureClient('http://127.0.0.1:18997');
mount(() => <App logoMark={logoMark} />);

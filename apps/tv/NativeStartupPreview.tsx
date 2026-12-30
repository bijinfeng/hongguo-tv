import { mount } from 'nsh';
import { NativeStartupFixture } from '../../packages/app/test/NativeStartup';
import logoMark from './assets/hongguo-logo.png';
mount(() => <NativeStartupFixture logoMark={logoMark} target='tv' />);

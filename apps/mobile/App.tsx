import { mount } from 'nsh';
import { NativeCore } from 'hongguo-mobile/native';
import { NativeApp } from '../../packages/app/src/mobile/index';
import runtime from './runtime.generated.json';
import logoMark from './assets/hongguo-logo.png';

mount(() => <NativeApp logoMark={logoMark} runtime={runtime} openCore={() => NativeCore.open()} />);

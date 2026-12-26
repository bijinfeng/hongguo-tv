import { expect, test } from 'nsh/test';
import { effectiveNavStyle, glassTierFor } from '../../../ui/src/mobile/foundation';

export function registerMobileMaterialTests() {
  test('mobile glass tiers follow the host backdrop capability by OS version', () => {
    expect(glassTierFor('android', '33')).toBe('system');
    expect(glassTierFor('android', '36')).toBe('system');
    expect(glassTierFor('android', '31')).toBe('blur');
    expect(glassTierFor('android', '32')).toBe('blur');
    expect(glassTierFor('android', '30')).toBe('opaque');
    expect(glassTierFor('android', '26')).toBe('opaque');
    expect(glassTierFor('android', '')).toBe('opaque');
    expect(glassTierFor('ios', '26.0')).toBe('system');
    expect(glassTierFor('ios', '18.2')).toBe('blur');
    expect(glassTierFor('web', '0.0')).toBe('blur');
    expect(glassTierFor('linux', '')).toBe('opaque');
  });

  test('mobile bottom navigation keeps classic when chosen and falls back only without blur', () => {
    expect(effectiveNavStyle('glass', 'system')).toBe('glass');
    expect(effectiveNavStyle('glass', 'blur')).toBe('glass');
    expect(effectiveNavStyle('glass', 'opaque')).toBe('classic');
    expect(effectiveNavStyle('classic', 'system')).toBe('classic');
    expect(effectiveNavStyle('classic', 'blur')).toBe('classic');
    expect(effectiveNavStyle('classic', 'opaque')).toBe('classic');
  });
}

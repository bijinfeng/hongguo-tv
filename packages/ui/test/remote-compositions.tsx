import { expect, type OpenOptions, test } from 'nsh/test';
import { open } from './open';

import type { ProductTarget } from '../src/foundation';

/** App-owned input compositions; the official primitives keep their own upstream coverage. */
export function registerRemoteCompositionTests(
  entry: string,
  options: { target?: ProductTarget } = {},
) {
  const target = options.target ?? 'desktop';
  const settings = (): OpenOptions => ({
    platform: 'macos',
    width: target === 'tv' ? 1920 : 1440,
    height: target === 'tv' ? 1080 : 1000,
    colorScheme: 'light',
    reducedMotion: true,
    clock: {},
    network: {},
  });

  if (target === 'tv') {
    test('activation refs focus confirm-mode entries before their editor refs exist', async () => {
      const app = await open(entry, settings());
      expect(app.shows('id:remote-title')).toBe(false);
      expect(app.shows('id:remote-search')).toBe(false);
      expect(app.count('id:remote-title-activate')).toBe(1);
      expect(app.count('id:remote-search-activate')).toBe(1);
      await app.waitFor('text:inputRefs:title:false · search:false');

      await app.press('id:remote-title-focus-activation');
      await app.keyboard.press('enter');
      await app.waitFor('id:remote-title');
      expect(app.shows('id:remote-title-activate')).toBe(false);
      expect(app.count('id:remote-title')).toBe(1);
      await app.waitFor('text:inputRefs:title:true · search:false');
      await app.type('id:remote-title', '续写');
      await app.keyboard.press('escape');
      await app.waitFor('id:remote-title-activate');
      expect(app.shows('id:remote-title')).toBe(false);

      // A new activation root is reported after editing closes, not a stale input proxy.
      await app.press('id:remote-title-focus-activation');
      await app.keyboard.press('enter');
      await app.waitFor('id:remote-title');
      expect(app.value('id:remote-title')).toBe('春山不负续写');
      await app.keyboard.press('escape');
      await app.waitFor('id:remote-title-activate');

      // SearchField forwards the same activation/editor ref contract through its frame.
      await app.press('id:remote-search-focus-activation');
      await app.keyboard.press('enter');
      await app.waitFor('id:remote-search');
      expect(app.shows('id:remote-search-activate')).toBe(false);
      expect(app.count('id:remote-search')).toBe(1);
      await app.waitFor('text:inputRefs:title:true · search:true');
      await app.keyboard.press('escape');
      await app.waitFor('id:remote-search-activate');
      app.dispose();
    });
  }

  test('search composition keeps its controlled value, clear, pending and error feedback', async () => {
    const app = await open(entry, settings());
    if (target === 'tv') await app.press('id:remote-search-activate');
    await app.type('id:remote-search', '春山');
    expect(app.value('id:remote-search')).toBe('春山');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.waitUntil(() =>
      app.texts().some((text) => text.includes('query:春山 · submitted:none · submits:0'))
    );
    await app.press('id:remote-search-clear');
    if (target === 'tv') await app.press('id:remote-search-activate');
    expect(app.value('id:remote-search')).toBe('');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:remote-search-submit');
    await app.waitFor('text:请输入搜索内容');
    expect(app.texts().some((text) => text.includes('submits:0'))).toBe(true);
    if (target === 'tv') await app.press('id:remote-search-activate');
    await app.type('id:remote-search', '春山');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:remote-search-submit');
    await app.waitUntil(() =>
      app.texts().some((text) => text.includes('query:春山 · submitted:春山 · submits:1'))
    );
    expect(app.shows('text:请输入搜索内容')).toBe(false);
    await app.press('id:remote-search-pending-toggle');
    if (target === 'tv') await app.press('id:remote-search-activate');
    await app.clear('id:remote-search');
    await app.type('id:remote-search', '夏');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:remote-search-submit');
    expect(app.texts().some((text) => text.includes('query:夏 · submitted:春山 · submits:1'))).toBe(
      true,
    );
    await app.press('id:remote-search-pending-toggle');
    await app.press('id:remote-search-submit');
    await app.waitUntil(() =>
      app.texts().some((text) => text.includes('query:夏 · submitted:夏 · submits:2'))
    );
    app.dispose();
  });

  test('remote text entry retains the draft, accepts external updates and blocks disabled editing', async () => {
    const app = await open(entry, settings());
    if (target === 'tv') await app.press('id:remote-title-activate');
    await app.clear('id:remote-title');
    await app.type('id:remote-title', '山海');
    await app.waitUntil(() => app.texts().some((text) => text.startsWith('title:山海')));
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:remote-title-external');
    await app.waitUntil(() => app.texts().some((text) => text.startsWith('title:外部更新')));
    await app.press('id:remote-title-disable-toggle');
    if (target === 'tv') expect(app.enabled('id:remote-title-activate')).toBe(false);
    else expect(app.enabled('id:remote-title')).toBe(false);
    expect(app.texts().some((text) => text.startsWith('title:外部更新'))).toBe(true);
    app.dispose();
  });

  test('remote slider previews, cancels with restoration, commits and rolls back when disabled', async () => {
    const app = await open(entry, settings());
    await app.press('id:remote-slider-reset');
    await app.press('id:remote-slider-adjust');
    await app.keyboard.press('right');
    await app.waitFor('text:当前 36 · 已确认 35');
    await app.waitFor('text:调整 1 次 · 确认 0 次 · 取消 0 次');
    await app.keyboard.press('escape');
    await app.waitFor('text:当前 35 · 已确认 35');
    await app.waitFor('text:调整 2 次 · 确认 0 次 · 取消 1 次');
    await app.keyboard.press('enter');
    await app.keyboard.press('right');
    await app.keyboard.press('enter');
    await app.waitFor('text:当前 36 · 已确认 36');
    await app.waitFor('text:调整 3 次 · 确认 1 次 · 取消 1 次');
    await app.press('id:remote-slider-reset');
    await app.press('id:remote-slider-adjust');
    await app.keyboard.press('right');
    await app.waitFor('text:当前 36 · 已确认 35');
    await app.press('id:remote-slider-disable-after-edit');
    await app.wait(600);
    await app.waitFor('text:当前 35 · 已确认 35');
    await app.waitFor('text:调整 2 次 · 确认 0 次 · 取消 1 次');
    app.dispose();
  });
}

import { expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';

/** Control preview fixtures mounted through the product's SuitePreview entry. */
export function registerControlPreviewTests(
  entry = './SuitePreview.tsx',
  mode: TestMode = 'all',
) {
  const { shared } = hostTests(mode);

  shared('controls keep disabled actions inert, readable covers and keyboard input', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'macos',
      reducedMotion: true,
      network: {},
      host: { params: { preview: 'controls' } },
    });
    expect(app.enabled('搜索')).toBe(false);
    expect(app.enabled('未开放')).toBe(false);
    await app.type('id:search-input', '重生');
    expect(app.enabled('搜索')).toBe(true);
    await app.press('搜索');
    await app.waitFor('封面加载失败仍可阅读长标题');
    app.dispose();
  });

  shared(
    'cinema controls keep values, disabled actions and semantic overlays operable',
    async () => {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        reducedMotion: true,
        network: {},
        host: { params: { preview: 'player-controls', target: 'desktop' } },
      });
      expect(app.enabled('下一集')).toBe(false);
      await app.press('播放');
      await app.waitFor('25 / 102');
      await app.press('选集');
      await app.waitFor('第 1 集');
      expect(app.enabled('第 2 集 · 未开放')).toBe(false);
      await app.keyboard.press('escape');
      await app.waitFor('播放器控件预览');
      await app.press('控件预览');
      expect(app.shows('播放')).toBe(false);
      app.dispose();
    },
  );
}

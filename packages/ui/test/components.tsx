import { expect, open, test, type OpenOptions } from 'nsh/test';

export interface ComponentTestOptions {
  artifacts?: string;
  host?: boolean | 'macos' | 'android' | 'web';
  reducedMotion?: boolean;
  target?: 'desktop' | 'tv';
  /** An optional group limits screenshot acceptance; behavior tests still run. */
  screen?:
    | 'foundation'
    | 'controls'
    | 'forms'
    | 'navigation'
    | 'layers'
    | 'content'
    | 'cinema'
    | 'feedback';
}

/** Public package acceptance, against the same interactive gallery used in the native host. */
export function registerComponentTests(entry: string, options: ComponentTestOptions = {}) {
  // The remote keyboard and slider controls are native gallery surfaces; the Web host renders
  // the same components without them, so those interaction contracts stay in the native entry.
  const native = options.host === 'web' ? test.skip : test;
  const settings = (colorScheme: 'light' | 'dark' = 'light'): OpenOptions => ({
    platform: options.host === 'android' ? 'android' : options.host === 'web' ? 'web' : 'macos',
    ...(options.host === 'android'
      ? {}
      : {
          width: options.target === 'tv' ? 1920 : 1440,
          height: options.target === 'tv' ? 1080 : 1000,
        }),
    colorScheme,
    reducedMotion: options.reducedMotion ?? true,
    ...(options.host ? {} : { clock: {} }),
    network: {},
  });
  test('composed search retains the draft and submits its caller-owned value', async () => {
    const app = await open(entry, settings());
    await app.press('id:gallery-sheet-forms');
    if (options.target === 'tv') {
      await app.press('id:gallery-query-activate');
    }
    await app.type('id:gallery-query', '春山');
    if (options.host && options.artifacts)
      await app.screenshot(`${options.artifacts}/input-editing.png`);
    expect(app.value('id:gallery-query')).toBe('春山');
    if (options.target === 'tv') await app.keyboard.press('escape');
    await app.press('id:gallery-query-submit');
    await app.waitFor('text:搜索：春山');
    if (options.target === 'tv') await app.press('id:gallery-query-activate');
    expect(app.value('id:gallery-query')).toBe('春山');
    app.dispose();
  });
  if (options.target === 'tv')
    native('TV remote keyboard edits, clears and submits the controlled query', async () => {
      const app = await open(entry, settings());
      await app.press('id:gallery-sheet-forms');
      await app.press('id:gallery-remote-keyboard-Q');
      await app.press('id:gallery-remote-keyboard-1');
      expect(app.shows('text:Q1')).toBe(true);
      await app.press('id:gallery-remote-keyboard-backspace');
      expect(app.shows('text:Q')).toBe(true);
      await app.press('id:gallery-remote-keyboard-clear');
      await app.press('id:gallery-remote-keyboard-Q');
      await app.press('id:gallery-remote-keyboard-submit');
      await app.waitFor('text:搜索：Q');
      app.dispose();
    });
  native(
    'slider separates preview, confirmation and TV cancellation with source restoration',
    async () => {
      const app = await open(entry, settings());
      await app.press('id:gallery-sheet-forms');
      await app.press('id:gallery-slider-reset');
      await app.keyboard.press('tab');

      await app.keyboard.press('enter');
      await app.keyboard.press('right');
      await app.waitFor('text:当前 36 · 已确认 35');
      if (options.host && options.artifacts)
        await app.screenshot(`${options.artifacts}/slider-preview.png`);
      await app.waitFor('text:调整 1 次 · 确认 0 次 · 取消 0 次');
      await app.keyboard.press('escape');
      await app.waitFor('text:当前 35 · 已确认 35');
      await app.waitFor('text:调整 2 次 · 确认 0 次 · 取消 1 次');
      await app.keyboard.press('enter');
      await app.keyboard.press('right');
      await app.waitFor('text:当前 36 · 已确认 35');
      await app.keyboard.press('enter');
      await app.waitFor('text:当前 36 · 已确认 36');
      await app.waitFor('text:调整 3 次 · 确认 1 次 · 取消 1 次');
      app.dispose();
    },
  );

  if (options.target === 'tv')
    native('disabling an active remote adjustment rolls back without committing', async () => {
      const app = await open(entry, settings());
      try {
        await app.press('id:gallery-sheet-forms');
        await app.press('id:gallery-slider-reset');
        await app.press('id:gallery-slider-adjust');
        await app.keyboard.press('right');
        await app.waitFor('text:当前 36 · 已确认 35');
        await app.press('id:gallery-slider-disable-after-edit');
        await app.wait(600);
        await app.waitFor('text:当前 35 · 已确认 35');
        await app.waitFor('text:调整 2 次 · 确认 0 次 · 取消 1 次');
      } finally {
        app.dispose();
      }
    });

  test('search pending preserves drafts, blocks submission and recovers', async () => {
    const app = await open(entry, settings());
    await app.press('id:gallery-sheet-forms');
    if (options.target === 'tv') await app.press('id:gallery-query-activate');
    await app.type('id:gallery-query', '原搜索');
    await app.submit('id:gallery-query');
    await app.waitFor('text:搜索：原搜索');
    if (options.target === 'tv') await app.keyboard.press('escape');
    await app.press('id:gallery-query-pending');
    if (options.target === 'tv') await app.press('id:gallery-query-activate');
    await app.clear('id:gallery-query');
    await app.type('id:gallery-query', '保留草稿');
    await app.submit('id:gallery-query');
    if (options.target === 'tv') await app.keyboard.press('escape');
    expect(app.shows('text:搜索：原搜索')).toBe(true);
    expect(app.shows('text:搜索：保留草稿')).toBe(false);
    await app.press('id:gallery-query-submit');
    expect(app.shows('text:搜索：保留草稿')).toBe(false);
    if (options.target === 'tv') {
      expect(app.enabled('id:gallery-input-disabled-activate')).toBe(false);
      expect(app.shows('role:button[短剧名称错误示例：未输入]')).toBe(true);
    }
    if (options.host && options.artifacts)
      await app.screenshot(`${options.artifacts}/search-pending-and-disabled.png`);
    await app.press('id:gallery-query-pending');
    await app.press('id:gallery-query-submit');
    await app.waitFor('text:搜索：保留草稿');
    app.dispose();
  });

  native('removable chips preserve caller state and focus continuity', async () => {
    const app = await open(entry, settings());
    await app.press('id:gallery-sheet-content');
    await app.press('id:gallery-chips-city');
    await app.waitFor('id:gallery-chips-city', { state: 'gone' });
    await app.keyboard.press('enter');
    await app.waitFor('id:gallery-chips-finished', { state: 'gone' });
    await app.keyboard.press('enter');
    await app.waitFor('id:gallery-chips-city');
    await app.waitFor('id:gallery-chips-finished');
    app.dispose();
  });
  native(
    'composition recipes keep suggestions, source actions and cinema interactive',
    async () => {
      const app = await open(entry, settings());
      await app.press('id:gallery-sheet-forms');
      await app.press('id:gallery-show-suggestions');
      await app.waitFor('id:search-suggestions');
      await app.press('id:gallery-suggestion-drama');
      expect(app.value('id:search-input')).toBe('春山不负');
      expect(app.shows('id:search-suggestions')).toBe(false);
      await app.press('id:gallery-sheet-navigation');
      await app.press('id:gallery-back');
      await app.waitFor('text:当前位置：分类');
      // The cinema tone is the same control, still named by its destination and focusable.
      await app.press('id:gallery-back-cinema');
      await app.waitFor('label:返回详情');
      await app.press('id:gallery-load-more');
      await app.press('id:gallery-load-more');
      expect(app.enabled('id:gallery-load-more')).toBe(false);
      await app.waitFor('text:已加载 36 条演示条目');
      await app.press('id:gallery-sheet-cinema');
      await app.press('label:切换播放状态');
      await app.waitFor('text:播放中 · 示例画面');
      await app.press('id:gallery-open-episode-panel');
      await app.waitFor('text:选集 · 示例');
      await app.keyboard.press('escape');
      await app.waitFor('text:选集 · 示例', { state: 'gone' });
      app.dispose();
    },
  );
}

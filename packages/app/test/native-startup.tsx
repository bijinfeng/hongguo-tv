import { expect, test } from 'nsh/test';
import { open } from './open';

export function registerNativeStartupTests(
  entry = './Preview.tsx',
  product: 'desktop' | 'tv' = 'desktop',
) {
  const root = `id:${product === 'tv' ? 'app-tv' : 'app-desktop'}`;
  test('shared native bootstrap delegates startup rendering and hands one store off until drain completion', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'bootstrap-contract' } },
    });
    await app.waitFor('加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试');
    expect(app.shows('id:bootstrap-startup')).toBe(true);
    expect(app.shows('id:bootstrap-ready')).toBe(false);
    expect(app.texts().some((value) => value.includes('store-created'))).toBe(false);
    await app.press('重试');
    await app.waitFor('id:bootstrap-ready');
    expect(app.shows('id:bootstrap-startup')).toBe(false);
    const readyEvents = app.texts().find((value) => value.includes('store-created')) ?? '';
    expect(readyEvents.split('store-created').length - 1).toBe(1);
    expect(readyEvents.split('opened').length - 1).toBe(2);
    expect(readyEvents.includes('ready')).toBe(true);
    await app.press('移除应用');
    await app.waitFor('id:bootstrap-ready', { state: 'gone' });
    const draining = app.texts().find((value) => value.includes('draining')) ?? '';
    expect(draining.includes('draining')).toBe(true);
    expect(draining.includes('closed')).toBe(false);
    expect(draining.includes('session-disposed')).toBe(false);
    await app.press('完成关闭');
    await app.waitFor('text:closed:1 · disposed:1');
    const closed = app.texts().find((value) => value.includes('session-disposed')) ?? '';
    expect(closed.split('store-created').length - 1).toBe(1);
    expect(closed.split('closed').length - 1).toBe(1);
    expect(closed.split('session-disposed').length - 1).toBe(1);
    expect(app.requests().some((request) => request.url.includes('/api/v1'))).toBe(false);
  });
  test('native startup preserves failure, retries into shared UI and closes its owned session', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'failure' } },
    });
    await app.waitFor('加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试');
    expect(app.shows(root)).toBe(false);
    expect(app.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
    await app.press('重试');
    await app.waitFor(root);
    expect(app.texts().find((t) => t.includes('opened|opened'))).toBeDefined();
    expect(app.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
    await app.press('移除应用');
    await app.waitFor(root, { state: 'gone' });
    const events = app.texts().find((t) => t.includes('session-disposed')) || '';
    expect(events.split('closed').length - 1).toBe(1);
    expect(events.split('session-disposed').length - 1).toBe(1);
  });
  test('native open completing after removal disposes without mounting or issuing business calls', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'late' } },
    });
    await app.waitFor('正在打开…');
    await app.press('移除应用');
    await app.press('完成启动');
    await app.waitFor('opened|session-disposed');
    expect(app.shows(root)).toBe(false);
    expect(app.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
  });
  test('final viewing checkpoint drains behind earlier writes and keeps its original core across replacement', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'drain' } },
    });
    await app.waitFor('writing-1');
    await app.press('移除应用');
    expect(app.shows('正在观看')).toBe(false);
    expect(app.texts().some((t) => t.includes('closed'))).toBe(false);
    await app.press('完成写入');
    await app.waitFor('writing-1|committed-1|writing-5');
    expect(app.texts().some((t) => t.includes('closed'))).toBe(false);
    await app.press('完成写入');
    await app.waitFor('writing-1|committed-1|writing-5|committed-5|closed');
    expect(app.texts().some((t) => t.includes('foreign'))).toBe(false);
  });
  test('HTTP preview is explicit and invalid modes never open native core or silently fall back', async () => {
    const preview = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'http-preview' } },
      network: { '*': { body: { ok: true, data: { favorites: [], entries: [], owner_id: '' } } } },
    });
    await preview.waitFor(root);
    expect(preview.requests().some((r) => r.url.includes('/api/v1/library'))).toBe(true);
    expect(preview.shows('none')).toBe(true);
    const invalid = await open(entry, {
      host: { params: { preview: 'native-startup', scenario: 'invalid' } },
    });
    await invalid.waitFor('应用配置不可用，请重新安装或联系维护者');
    expect(invalid.shows(root)).toBe(false);
    expect(invalid.shows('none')).toBe(true);
    expect(invalid.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
  });
}

import type { App } from 'nsh/test';

/** Exercises the public TV hierarchy; desktop keeps its direct library rail. */
export async function openHistory(app: App, target: 'desktop' | 'tv') {
  if (target === 'desktop') return app.press('id:nav-history');
  for (let depth = 0; depth < 4 && !app.shows('id:nav-mine'); depth++) await app.back();
  await app.press('id:nav-mine');
  await app.press('id:mine-history');
}

export async function openAccount(app: App, target: 'desktop' | 'tv', name = '登录') {
  if (target === 'desktop') {
    await app.press('id:nav-account');
    await app.waitFor('id:nav-account-page');
    await app.press('id:nav-account-page');
    await app.waitFor('id:account-scroll');
    if (name !== '登录') await app.waitFor(`id:account-summary >> text:${name}`);
    return;
  }
  for (let depth = 0; depth < 4 && !app.shows('id:nav-mine'); depth++) await app.back();
  await app.press('id:nav-mine');
  await app.press('id:mine-account');
}

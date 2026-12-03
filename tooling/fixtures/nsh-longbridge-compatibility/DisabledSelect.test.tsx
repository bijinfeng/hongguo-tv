import { expect, open, test } from 'nsh/test';

test('an official Select disabled after opening rejects a stale item activation', async () => {
  const app = await open('./DisabledSelect.tsx');
  try {
    await app.press('id:select').catch((error) => {
      if (!app.texts().includes('Disabled')) throw error;
    });
    await app.waitFor('text:Disabled');
    expect(app.enabled('role:combobox[Genre]')).toBe(false);
    if (app.shows('role:option[Period]')) {
      await app.press('role:option[Period]').catch((error) => {
        if (app.enabled('role:option[Period]')) throw error;
      });
    }
    expect(app.shows('text:Selected: all')).toBe(true);
  } finally {
    app.dispose();
  }
});

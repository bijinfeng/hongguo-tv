import { open, test } from 'nsh/test';
test('table releases Enter after focus moves to an official Button', async () => {
  const app = await open('./TableFocus.tsx', {
    width: 900,
    height: 600,
    reducedMotion: true,
    network: {},
  });
  try {
    await app.press('id:target');
    await app.waitFor('text:button');
    await app.press('id:focus-table');
    await app.keyboard.press('enter');
    await app.waitFor('text:table:1');
    await app.press('id:focus-button');
    await app.keyboard.press('enter');
    await app.waitFor('text:button');
  } finally {
    app.dispose();
  }
});

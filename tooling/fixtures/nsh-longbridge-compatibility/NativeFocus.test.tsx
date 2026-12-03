import { test, open } from 'nsh/test';
test('native official AlertDialog initially focuses Cancel', async () => {
  const app = await open('./Focus.tsx');
  try {
    await app.press('id:open-alert');
    await app.waitFor('id:cancel');
    await app.keyboard.press('enter');
    await app.waitFor('text:Cancelled');
  } finally {
    app.dispose();
  }
});
test('native official menu restores keyboard focus to its trigger', async () => {
  const app = await open('./Focus.tsx');
  try {
    await app.press('id:open-menu');
    await app.waitFor('id:menu-item');
    await app.keyboard.press('escape');
    await app.waitFor('id:menu-item', { state: 'gone' });
    await app.keyboard.press('enter');
    await app.waitFor('id:menu-item');
  } finally {
    app.dispose();
  }
});

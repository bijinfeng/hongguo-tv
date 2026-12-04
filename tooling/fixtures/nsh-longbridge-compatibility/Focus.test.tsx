import { test, open } from 'nsh/test';

// Positive requirements: these must pass before claiming stable-release focus compatibility.
test('official AlertDialog initially focuses Cancel', async () => {
  const app = await open('./Focus.tsx', {
    platform: 'macos',
    clock: {},
    network: {},
    reducedMotion: true,
  });
  try {
    await app.press('id:open-alert');
    await app.wait(100);
    await app.keyboard.press('enter');
    await app.waitFor('text:Cancelled');
  } finally {
    app.dispose();
  }
});

test('official menu returns keyboard focus to its trigger', async () => {
  const app = await open('./Focus.tsx', {
    platform: 'macos',
    clock: {},
    network: {},
    reducedMotion: true,
  });
  try {
    await app.press('id:open-menu');
    await app.waitFor('id:menu-item');
    await app.keyboard.press('escape');
    await app.waitFor('id:menu-item', { state: 'gone' });
    await app.wait(100);
    await app.keyboard.press('enter');
    await app.waitFor('id:menu-item');
  } finally {
    app.dispose();
  }
});

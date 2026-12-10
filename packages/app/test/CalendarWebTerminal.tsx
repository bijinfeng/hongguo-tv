import { open, test } from 'nsh/test';

/** One production Web case against an isolated HTTP fixture, without NSH network stubs. */
export function registerCalendarWebTerminalTest(
  entry: string,
  artifacts: string,
  options: {
    name: string;
    width: number;
    height: number;
    colorScheme: 'light' | 'dark';
    newerIntent: boolean;
  },
) {
  test(options.name, async () => {
    const app = await open(entry, {
      width: options.width,
      height: options.height,
      colorScheme: options.colorScheme,
      reducedMotion: options.width === 1180,
      network: 'live',
    });
    try {
      await app.press('id:nav-calendar');
      await app.waitFor('id:calendar-upcoming-301');
      // The page fills its viewport itself, so the first continuation is requested without a
      // press; the fixture fails that request once.
      await app.waitFor('重试加载更多');
      await app.press('id:calendar-more');
      await app.waitFor('id:calendar-upcoming-302');
      // The retry's sparse answer advances through the independent cursors on the page's own
      // fill check, ending on the delayed terminal page.
      if (!options.newerIntent) await app.screenshot(`${artifacts}/pending.png`);
      await app.waitFor('id:calendar-released-102');
      await app.waitFor('id:calendar-more', { state: 'gone' });

      if (options.newerIntent) {
        await app.press('id:calendar-date-20261115');
        await app.waitFor('id:calendar-upcoming-311');
        await app.screenshot(`${artifacts}/terminal.png`);
        await app.press('id:calendar-date-20261114');
        await app.waitFor('id:calendar-released-102');
        await app.screenshot(`${artifacts}/terminal-cached.png`);
      } else {
        await app.wait(250);
        await app.screenshot(`${artifacts}/terminal.png`);
        await app.screenshot(`${artifacts}/keyboard-destination.png`);
      }
    } finally {
      app.dispose();
    }
  });
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chmodSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  fontScaleRestoreArgs,
  tvEmulator,
  tvAcceptanceProfiles,
  tvTestArgs,
  writeTvThemeResources,
} from '../src/tv-host.mjs';
import { root } from '../src/process.mjs';

// TV suites used to repeat this preamble. `output` shells out to adb, so these tests hand
// it a fake adb: a node script that answers `devices` and `emu avd name` from a fixture and
// records every invocation. What matters is not adb but the three rules the copies disagreed on:
// exactly one ready emulator, the serial pinned onto every later call, and an optional AVD check.

const ONE_EMULATOR = 'List of devices attached\nemulator-5554\tdevice\n';

test('routine TV acceptance does not multiply device runs by font extremes', () => {
  assert.deepEqual(
    tvAcceptanceProfiles().map((profile) => profile.name),
    ['light', 'dark'],
  );
  assert.equal(
    tvAcceptanceProfiles().every((profile) => profile.font === '1.0'),
    true,
  );
  assert.equal(tvAcceptanceProfiles('light').length, 1);
});

test('TV font boundary profiles remain explicit and reject unsupported selections', () => {
  assert.equal(tvAcceptanceProfiles('large-text')[0].font, '1.3');
  assert.equal(tvAcceptanceProfiles('extra-large-text', true)[0].font, '2.0');
  assert.equal(tvAcceptanceProfiles('all', true).length, 4);
  assert.equal(tvAcceptanceProfiles('all').length, 3);
  assert.throws(() => tvAcceptanceProfiles('extra-large-text'), /Unknown TV acceptance profile/);
  assert.throws(() => tvAcceptanceProfiles('typo'), /Unknown TV acceptance profile/);
});

/** A throwaway adb that records calls and answers from `answers`. */
function fakeAdb(t, answers) {
  const dir = mkdtempSync(join(tmpdir(), 'fake-adb-'));
  const script = join(dir, 'adb.mjs');
  const log = join(dir, 'calls.jsonl');
  writeFileSync(
    script,
    `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (args[0] === 'devices') process.stdout.write(${JSON.stringify(answers.devices)});
else if (args.includes('emu') && args.includes('name'))
  process.stdout.write((${JSON.stringify(answers.avd ?? '')}) + '\\n');
`,
  );
  chmodSync(script, 0o755);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const calls = () =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      : [];
  return { script, calls };
}

test('accepts exactly one ready emulator and pins its serial', (t) => {
  const { script, calls } = fakeAdb(t, { devices: ONE_EMULATOR });
  const { serial, device } = tvEmulator({ adb: script });
  assert.equal(serial, 'emulator-5554');
  device(['shell', 'getprop']);
  assert.deepEqual(calls().at(-1), ['-s', 'emulator-5554', 'shell', 'getprop']);
});

test('rejects zero, several, or non-ready targets', (t) => {
  const none = fakeAdb(t, { devices: 'List of devices attached\n' });
  assert.throws(() => tvEmulator({ adb: none.script }), /exactly one Android TV emulator/);

  const two = fakeAdb(t, { devices: `${ONE_EMULATOR}emulator-5556\tdevice\n` });
  assert.throws(() => tvEmulator({ adb: two.script }), /exactly one Android TV emulator/);

  const offline = fakeAdb(t, { devices: 'List of devices attached\nemulator-5554\toffline\n' });
  assert.throws(() => tvEmulator({ adb: offline.script }), /exactly one Android TV emulator/);
});

test('keeps each suite its own wording', (t) => {
  const { script } = fakeAdb(t, { devices: 'List of devices attached\n' });
  assert.throws(
    () => tvEmulator({ adb: script, message: 'Requires one ready Android TV emulator' }),
    /^Error: Requires one ready Android TV emulator$/,
  );
});

test('pins the AVD name only when asked', (t) => {
  const pinned = fakeAdb(t, { devices: ONE_EMULATOR, avd: 'hongguo-tv-api34-arm64' });
  const { device } = tvEmulator({ adb: pinned.script, avd: 'hongguo-tv-api34-arm64' });
  assert.deepEqual(pinned.calls().at(-1), ['-s', 'emulator-5554', 'emu', 'avd', 'name']);
  device(['shell', 'true']);

  const wrong = fakeAdb(t, { devices: ONE_EMULATOR, avd: 'some-phone' });
  assert.throws(
    () => tvEmulator({ adb: wrong.script, avd: 'hongguo-tv-api34-arm64' }),
    /Requires the pinned hongguo-tv-api34-arm64 test AVD, got some-phone/,
  );
});

test('does not probe the AVD when none was requested', (t) => {
  const { script, calls } = fakeAdb(t, { devices: ONE_EMULATOR });
  tvEmulator({ adb: script });
  assert.equal(
    calls().filter((args) => args.includes('emu')).length,
    0,
    'an unpinned suite must not pay for an extra adb round trip',
  );
});

test('font scale restoration deletes an unset value and restores a numeric one', () => {
  assert.deepEqual(fontScaleRestoreArgs('null'), [
    'shell',
    'settings',
    'delete',
    'system',
    'font_scale',
  ]);
  assert.deepEqual(fontScaleRestoreArgs('1.3'), [
    'shell',
    'settings',
    'put',
    'system',
    'font_scale',
    '1.3',
  ]);
});

test('the test:tv dispatcher forwards suite arguments and names every suite', () => {
  assert.deepEqual(tvTestArgs(['browsing', 'player']), ['player']);
  assert.deepEqual(tvTestArgs(['browsing', '--profile', 'extra-large-text']), [
    'browsing',
    '--profile',
    'extra-large-text',
  ]);
  assert.deepEqual(tvTestArgs(['calendar', 'focus']), ['focus']);
  assert.deepEqual(tvTestArgs(['startup']), []);
  assert.deepEqual(tvTestArgs(['business', 'settings']), ['settings']);
  assert.deepEqual(tvTestArgs(['retry']), ['remote']);
  for (const suite of ['emulator', 'updates'])
    assert.throws(() => tvTestArgs([suite, 'extra']), /takes no arguments/);
  assert.throws(() => tvTestArgs(['retry', 'extra']), /takes no arguments/);
  assert.throws(() => tvTestArgs([]), /Expected test:tv </);
  assert.throws(() => tvTestArgs(['unknown']), /Expected test:tv </);
});

test('the test:tv dispatcher runs suites in a child process and preserves their failure status', (t) => {
  const javaHome = mkdtempSync(join(tmpdir(), 'missing-tv-java-'));
  t.after(() => rmSync(javaHome, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, ['tooling/src/tv-host.mjs', 'browsing'], {
    cwd: root,
    env: { ...process.env, TV_JAVA_HOME: javaHome },
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(result.status, 1, result.error?.message);
  assert.doesNotMatch(result.stderr, /unsettled top-level await/);
  assert.match(result.stderr, /ENOENT|No such file or directory/);
});

function themeFixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'tv-theme-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const theme = JSON.parse(
    readFileSync(new URL('../../packages/ui/theme.tv.json', import.meta.url), 'utf8'),
  );
  return { directory, theme };
}

test('Android resources preserve numeric radius and convert RGBA into ARGB in both themes', async (t) => {
  const { directory, theme } = themeFixture(t);
  theme.cssVars.light.background = '#123456ab';
  theme.cssVars.light.foreground = '#111111ff';
  theme.cssVars.dark.foreground = '#fafafaff';
  theme.cssVars.light['cinema-focus'] = '#ffffff';
  theme.cssVars.dark.background = '#01020304';
  theme.cssVars.theme.radius = 12;
  theme.cssVars.theme['radius-lg'] = 16;
  await writeTvThemeResources(theme, directory);
  const light = readFileSync(join(directory, 'res/values/colors.xml'), 'utf8');
  const dark = readFileSync(join(directory, 'res/values-night/colors.xml'), 'utf8');
  assert.match(light, /<color name="tv_background">#ab123456<\/color>/);
  assert.match(light, /<color name="tv_foreground">#ff111111<\/color>/);
  assert.match(dark, /<color name="tv_foreground">#fffafafa<\/color>/);
  assert.match(light, /<color name="tv_cinema_focus">#ffffff<\/color>/);
  assert.match(dark, /<color name="tv_background">#04010203<\/color>/);
  assert.match(light, /<dimen name="tv_radius">12dp<\/dimen>/);
  assert.match(dark, /<dimen name="tv_radius">12dp<\/dimen>/);
  assert.doesNotMatch(light, /tv_radius_lg/);
  assert.doesNotMatch(light, /name="tv_primary/);
  await writeTvThemeResources(theme, directory, ['background', 'primary', 'primary-foreground']);
  const fixture = readFileSync(join(directory, 'res/values/colors.xml'), 'utf8');
  assert.match(fixture, /name="tv_primary_foreground"/);
  assert.match(fixture, /name="tv_foreground"/);
  assert.doesNotMatch(fixture, /name="tv_cinema_focus"/);
});

test('Android resources fill omitted base neutral tokens without copying them into the app theme', async (t) => {
  const { directory, theme } = themeFixture(t);
  assert.ok(!('radius' in theme.cssVars.theme));
  assert.ok(!('background' in theme.cssVars.light));
  await writeTvThemeResources(theme, directory, [
    'background',
    'primary',
    'primary-foreground',
    'cinema-focus',
  ]);
  const light = readFileSync(join(directory, 'res/values/colors.xml'), 'utf8');
  const dark = readFileSync(join(directory, 'res/values-night/colors.xml'), 'utf8');
  assert.match(light, /<color name="tv_background">#ffffffff<\/color>/);
  assert.match(light, /<color name="tv_foreground">#ff0a0a0a<\/color>/);
  assert.match(light, /<color name="tv_primary">#ff171717<\/color>/);
  assert.match(light, /<color name="tv_primary_foreground">#fffafafa<\/color>/);
  assert.match(dark, /<color name="tv_background">#ff0a0a0a<\/color>/);
  assert.match(dark, /<color name="tv_foreground">#fffafafa<\/color>/);
  assert.match(dark, /<color name="tv_primary">#ffe5e5e5<\/color>/);
  assert.match(light, /<color name="tv_cinema_focus">#ffffff<\/color>/);
  assert.match(light, /<dimen name="tv_radius">10dp<\/dimen>/);
  assert.doesNotMatch(light, /tv_radius_lg/);
});

test('Android resources reject unresolved or invalid radius tokens', async (t) => {
  const { directory, theme } = themeFixture(t);
  for (const radius of ['10px', NaN, Infinity, -1, undefined]) {
    theme.cssVars.theme.radius = radius;
    await assert.rejects(writeTvThemeResources(theme, directory), /radius must be a finite/);
  }
});

test('Android resources reject unresolved colors before writing XML', async (t) => {
  const { directory, theme } = themeFixture(t);
  for (const color of ['var(--foreground)', '#abcd', '<color/>', undefined]) {
    theme.cssVars.dark.foreground = color;
    await assert.rejects(writeTvThemeResources(theme, directory), /dark.foreground.*resolved hex/);
    assert.equal(existsSync(join(directory, 'res')), false);
  }
});

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

const uiRoot = resolve(import.meta.dirname, '../../packages/ui');
const readTheme = async (name) => JSON.parse(await readFile(resolve(uiRoot, name), 'utf8')).cssVars;
const desktop = await readTheme('theme.json');
const tv = await readTheme('theme.tv.json');

const productColors = [
  'brand',
  'brand-foreground',
  'discovery-art',
  'surface-subtle',
  'surface-strong',
  'surface-hover',
  'surface-active',
  'surface-selected',
  'navigation-selected',
  'choice-selected',
  'divider-subtle',
  'cinema',
  'cinema-foreground',
  'cinema-muted',
  'cinema-control',
  'cinema-active',
  'cinema-focus',
  'cinema-transparent',
];
const textRoles = [
  'text-display',
  'text-page',
  'text-section',
  'text-title',
  'text-content-title',
  'text-body',
  'text-meta',
  'text-caption',
  'text-numeric',
];
const measuredControlTokens = [
  'control-height-xs',
  'control-height-sm',
  'control-height-md',
  'control-height-lg',
  'control-height-touch-xs',
  'control-height-touch-sm',
  'control-height-touch-md',
  'control-height-touch-lg',
  'icon-size-xs',
  'icon-size-sm',
  'icon-size-md',
  'icon-size-lg',
];

test('themes keep product roles and only the official control sizes our layout measures', () => {
  const themeKeys = ['spacing', 'text-control', ...measuredControlTokens, ...textRoles];
  for (const [target, theme] of Object.entries({ desktop, tv })) {
    assert.deepEqual(Object.keys(theme.theme).sort(), [...themeKeys].sort(), `${target}:theme`);
    for (const appearance of ['light', 'dark'])
      assert.deepEqual(
        Object.keys(theme[appearance]).sort(),
        [...productColors].sort(),
        `${target}:${appearance}`,
      );
  }
  for (const key of [
    'background',
    'foreground',
    'primary',
    'input',
    'border',
    'button-default',
    'button-padding-x-md',
    'input-height-md',
    'radius-lg',
    'text-lg',
    'space-md',
  ])
    assert.ok(!(key in desktop.theme) && !(key in desktop.light), `does not copy ${key}`);
});

test('desktop and TV keep their documented content and control sizes', () => {
  assert.equal(desktop.theme.spacing, '4px');
  assert.equal(desktop.theme['text-control'], '14px');
  assert.deepEqual(
    measuredControlTokens.map((name) => desktop.theme[name]),
    [
      '24px',
      '28px',
      '32px',
      '36px',
      '32px',
      '36px',
      '40px',
      '48px',
      '12px',
      '14px',
      '16px',
      '16px',
    ],
  );
  assert.deepEqual(
    textRoles.map((name) => desktop.theme[name]),
    ['32px', '24px', '20px', '18px', '18px', '16px', '14px', '12px', '14px'],
  );

  assert.equal(tv.theme.spacing, '4px');
  assert.equal(tv.theme['text-control'], '14px');
  assert.deepEqual(
    measuredControlTokens.map((name) => tv.theme[name]),
    [
      '24px',
      '32px',
      '36px',
      '40px',
      '32px',
      '32px',
      '36px',
      '40px',
      '12px',
      '16px',
      '18px',
      '20px',
    ],
  );
  assert.deepEqual(
    textRoles.map((name) => tv.theme[name]),
    ['28px', '22px', '18px', '18px', '14px', '14px', '12px', '12px', '12px'],
  );
  // Button, input and menu sizes derive inside nsh-longbridge from these values.
  for (const name of ['button-height-lg', 'button-padding-x-lg', 'input-height-lg', 'radius-lg'])
    assert.ok(!(name in tv.theme), `TV theme derives ${name}`);
});

test('content surfaces share one ordered scale and stay tied to the official foreground and background', () => {
  const surface = (percent) =>
    `color-mix(in oklab, var(--foreground) ${percent}%, var(--background))`;
  const percent = (value) => Number(value.match(/var\(--foreground\) (\d+)%/)[1]);
  for (const [target, theme] of Object.entries({ desktop, tv })) {
    for (const appearance of ['light', 'dark']) {
      const colors = theme[appearance];
      for (const name of [
        'surface-subtle',
        'surface-strong',
        'surface-hover',
        'surface-active',
        'surface-selected',
        'navigation-selected',
        'choice-selected',
      ]) {
        assert.match(colors[name], /var\(--background\)\)$/, `${target}:${appearance}:${name}`);
        assert.doesNotMatch(colors[name], /transparent/, `${target}:${appearance}:${name}`);
      }
      assert.ok(
        percent(colors['surface-subtle']) < percent(colors['surface-strong']) &&
          percent(colors['surface-strong']) < percent(colors['surface-hover']) &&
          percent(colors['surface-hover']) < percent(colors['surface-active']),
        `${target}:${appearance} surface fill order`,
      );
      assert.equal(colors['surface-active'], colors['surface-selected']);
      assert.equal(
        colors['divider-subtle'],
        'color-mix(in oklab, var(--foreground) 8%, transparent)',
      );
    }
    assert.equal(theme.light['surface-subtle'], surface(2));
    assert.equal(theme.light['surface-strong'], surface(4));
    assert.equal(theme.light['surface-hover'], surface(7));
    assert.equal(theme.light['surface-active'], surface(10));
    assert.equal(theme.light['navigation-selected'], surface(6));
    assert.equal(theme.light['choice-selected'], surface(8));
    assert.equal(theme.dark['surface-subtle'], surface(7));
    assert.equal(theme.dark['surface-strong'], surface(15));
    assert.equal(theme.dark['surface-hover'], surface(21));
    assert.equal(theme.dark['surface-active'], surface(27));
    assert.equal(theme.dark['navigation-selected'], surface(15));
    assert.equal(theme.dark['choice-selected'], surface(21));
  }
  assert.deepEqual(desktop.light, tv.light);
  assert.deepEqual(desktop.dark, tv.dark);
});

test('official theme copying and the design token generator are retired', async () => {
  const sources = await readFile(resolve(uiRoot, 'src/foundation.ts'), 'utf8');
  const typography = await readFile(resolve(uiRoot, 'src/typography.ts'), 'utf8');
  const packageScripts = JSON.parse(
    await readFile(resolve(import.meta.dirname, '../../package.json'), 'utf8'),
  ).scripts;
  const design = await readFile(resolve(import.meta.dirname, '../../DESIGN.md'), 'utf8');
  const uiFiles = await readdir(resolve(uiRoot, 'src'));
  assert.ok(!uiFiles.includes('tokens.generated.ts'));
  assert.doesNotMatch(typography, /tokens\.generated/);
  assert.match(typography, /const typeTokens = \{/);
  for (const name of ['button-padding-x-', 'button-radius', 'font-weight-semibold', 'space-'])
    assert.ok(!sources.includes(name), `foundation derives ${name} from the official seed`);
  assert.ok(!('design:codegen' in packageScripts));
  assert.doesNotMatch(design, /```yaml\nofficial:/);
  assert.doesNotMatch(design, /pnpm design:codegen/);
});

test('product surfaces use named roles instead of ad-hoc opacity', async () => {
  const roots = [
    resolve(import.meta.dirname, '../../packages/app/src'),
    resolve(import.meta.dirname, '../../packages/ui/src'),
  ];
  const offenders = [];
  const retired = /(?:settings-surface|settings-divider|skeleton-surface)/;
  for (const root of roots) {
    for (const file of await readdir(root, { recursive: true })) {
      if (!file.endsWith('.tsx')) continue;
      const lines = (await readFile(resolve(root, file), 'utf8')).split('\n');
      lines.forEach((line, index) => {
        const surface =
          /bg-muted\/\d+/.test(line) ||
          /active:bg-border/.test(line) ||
          /active:bg-surface-selected\b/.test(line) ||
          /(?:hover|focus-within):bg-muted\b/.test(line) ||
          retired.test(line) ||
          (/bg-accent(?!-)/.test(line) && !/selection:bg-accent/.test(line));
        if (surface) offenders.push(`${file}:${index + 1}: ${line.trim()}`);
      });
    }
  }
  assert.deepEqual(offenders, []);
});

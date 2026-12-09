import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import { compile, readBlocks } from '../src/design-tokens.mjs';

const source = await readFile(resolve(import.meta.dirname, '../../DESIGN.md'), 'utf8');
// A small resolved registry fixture keeps file-only tooling checks independent of the NSH cache.
const official = {
  cssVars: {
    theme: {
      spacing: 4,
      radius: 10,
      'text-xs': 12,
      'text-sm': 14,
      'text-base': 16,
      'text-lg': 18,
      'control-height-xs': 24,
      'control-height-sm': 28,
      'control-height-md': 32,
      'control-height-lg': 36,
      'control-height-touch-xs': 32,
      'control-height-touch-sm': 36,
      'control-height-touch-md': 40,
      'control-height-touch-lg': 48,
      'button-height-xs': 24,
      'button-height-sm': 28,
      'button-height-md': 32,
      'button-height-lg': 36,
      'button-height-touch-xs': 32,
      'button-height-sm-touch': 36,
      'button-height-md-touch': 40,
      'button-height-lg-touch': 48,
      'icon-size-xs': 12,
      'icon-size-sm': 14,
      'icon-size-md': 16,
      'icon-size-lg': 16,
    },
    light: { background: '#ffffffff', muted: '#f5f5f5ff', primary: '#171717ff' },
    dark: { background: '#171717ff', muted: '#262626ff', primary: '#fafafaff' },
  },
};
const tvOverrides = {
  'text-display': '28px',
  'text-page': '22px',
  'text-section': '18px',
  'text-title': '18px',
  'text-content-title': '14px',
  'text-body': '14px',
  'text-meta': '12px',
  'text-caption': '12px',
  'text-numeric': '12px',
  'control-height-sm': 32,
  'control-height-md': 36,
  'control-height-lg': 40,
  'control-height-touch-sm': 32,
  'control-height-touch-md': 36,
  'control-height-touch-lg': 40,
  'button-height-sm': 32,
  'button-height-md': 36,
  'button-height-lg': 40,
  'button-height-sm-touch': 32,
  'button-height-md-touch': 36,
  'button-height-lg-touch': 40,
  'icon-size-sm': 16,
  'icon-size-md': 18,
  'icon-size-lg': 20,
};
const block = (name, body) => `\n\`\`\`yaml\n${name}:\n${body}\`\`\`\n`;

test('keeps official desktop defaults and applies only the documented TV contract', () => {
  const result = compile(source, official);
  const overridden = new Set(Object.keys(tvOverrides));
  for (const [section, tokens] of Object.entries(official.cssVars))
    for (const [name, value] of Object.entries(tokens)) {
      assert.equal(result.themes.desktop.cssVars[section][name], value, `desktop:${name}`);
      if (!(section === 'theme' && overridden.has(name)))
        assert.equal(result.themes.tv.cssVars[section][name], value, `tv:${name}`);
    }
  for (const [target, theme] of Object.entries(result.themes)) {
    assert.equal(theme.cssVars.theme['space-sm'], '12px');
    assert.equal(
      theme.cssVars.light['skeleton-surface'],
      official.cssVars.light.muted,
      `${target}:light skeleton`,
    );
    assert.equal(
      theme.cssVars.dark['skeleton-surface'],
      official.cssVars.dark.muted,
      `${target}:dark skeleton`,
    );
    assert.ok(!Object.keys(theme.cssVars.theme).some((name) => /^control-(sm|md|lg)-/.test(name)));
  }
  assert.equal(result.themes.desktop.cssVars.theme['text-display'], '32px');
  assert.equal(result.themes.desktop.cssVars.theme['text-page'], '24px');
  assert.equal(result.themes.desktop.cssVars.theme['text-section'], '20px');
  assert.equal(result.themes.desktop.cssVars.theme['text-title'], '18px');
  assert.equal(result.themes.desktop.cssVars.theme['text-content-title'], '18px');
  assert.equal(result.themes.desktop.cssVars.theme['text-body'], '16px');
  assert.equal(result.themes.desktop.cssVars.theme['text-meta'], '14px');
  assert.equal(result.themes.desktop.cssVars.theme['text-caption'], '12px');
  assert.equal(result.themes.desktop.cssVars.theme['text-numeric'], '14px');
  for (const [name, value] of Object.entries(tvOverrides))
    assert.equal(result.themes.tv.cssVars.theme[name], value, `tv:${name}`);
  assert.notDeepEqual(result.themes.desktop, result.themes.tv);
  assert.equal(result.ratios.body.lineHeight, 1.5);
  assert.equal(Object.keys(result.ratios).length, 9);
});

test('content aliases follow the official values instead of copying a second scale', () => {
  const changed = structuredClone(official);
  changed.cssVars.theme.spacing = 5;
  changed.cssVars.theme['text-base'] = 18;
  const result = compile(source, changed);
  assert.equal(result.themes.desktop.cssVars.theme['space-sm'], '15px');
  assert.equal(result.themes.desktop.cssVars.theme['text-body'], '18px');
  assert.equal(result.themes.desktop.cssVars.theme['control-height-md'], 32);
  // The TV role is a theme decision, not a copy of the desktop alias.
  assert.equal(result.themes.tv.cssVars.theme['text-body'], '14px');
});

test('rejects the retired base color, radius and control groups', () => {
  for (const name of ['colors', 'colors-tv', 'rounded', 'rounded-tv', 'controls', 'spacing'])
    assert.throws(
      () => compile(source + block(name, '  primary: 123\n'), official),
      /unsupported design/,
    );
  assert.throws(
    () => compile(source.replace('    brand:', '    primary:'), official),
    /unsupported red-product color/,
  );
  assert.throws(
    () => compile(source.replace('    xxs: 1', '    button-padding: 1'), official),
    /unsupported red-product.spacing/,
  );
});

test('rejects unsupported TV tokens and roles', () => {
  assert.throws(
    () =>
      compile(
        source.replace('    icon-size-lg: 20', '    icon-size-lg: 20\n    radius-lg: 12'),
        official,
      ),
    /unsupported TV token radius-lg/,
  );
  assert.throws(
    () => compile(source.replace('    button-height-lg: 40', '    button-height-lg: -1'), official),
    /invalid TV token button-height-lg/,
  );
  const start = source.indexOf('red-typography-tv:');
  assert.ok(start > 0);
  const withoutBody = source.slice(0, start) + source.slice(start).replace('  body:', '  unowned:');
  assert.throws(() => compile(withoutBody, official), /unsupported red-typography-tv/);
});

test('rejects missing content roles, unknown references and malformed color pairs', () => {
  assert.throws(
    () => compile(source.replace('  numeric:', '  unowned:'), official),
    /unsupported red-typography/,
  );
  assert.throws(
    () => compile(source.replace('var(--text-base)', 'var(--missing)'), official),
    /invalid typography.body.font-size/,
  );
  assert.throws(
    () => compile(source.replace('var(--text-base)', 'var(--primary)'), official),
    /invalid typography.body.font-size/,
  );
  assert.throws(
    () => compile(source.replace('var(--muted)', 'var(--missing)'), official),
    /unknown official color/,
  );
  assert.throws(
    () => compile(source.replace("light: '#fa7705'", "light: 'orange'"), official),
    /invalid color brand.light/,
  );
  assert.throws(
    () => compile(source.replace('    none: 0', '    none: -1'), official),
    /non-negative spacing multiplier/,
  );
});

test('rejects duplicate or unsupported design input instead of silently dropping it', () => {
  assert.throws(
    () => readBlocks(source + block('official', '  commit: fake\n')),
    /duplicate token/,
  );
  assert.throws(() => readBlocks(source.replace('    brand:', '   brand:')), /unsupported YAML/);
});

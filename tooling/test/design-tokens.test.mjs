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
    },
    light: { background: '#ffffffff', muted: '#f5f5f5ff', primary: '#171717ff' },
    dark: { background: '#171717ff', muted: '#262626ff', primary: '#fafafaff' },
  },
};
const block = (name, body) => `\n\`\`\`yaml\n${name}:\n${body}\`\`\`\n`;

test('keeps every official default intact and adds only content aliases', () => {
  const result = compile(source, official);
  for (const target of ['desktop', 'tv']) {
    for (const [section, tokens] of Object.entries(official.cssVars))
      for (const [name, value] of Object.entries(tokens))
        assert.equal(result.themes[target].cssVars[section][name], value, `${target}:${name}`);
    assert.equal(result.themes[target].cssVars.theme['space-sm'], '12px');
    assert.equal(result.themes[target].cssVars.theme['text-body'], '16px');
    assert.equal(
      result.themes[target].cssVars.light['skeleton-surface'],
      official.cssVars.light.muted,
    );
    assert.equal(
      result.themes[target].cssVars.dark['skeleton-surface'],
      official.cssVars.dark.muted,
    );
    assert.ok(
      !Object.keys(result.themes[target].cssVars.theme).some((name) =>
        /^control-(sm|md|lg)-/.test(name),
      ),
    );
  }
  assert.deepEqual(result.themes.desktop, result.themes.tv);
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
});

test('rejects the retired base color, radius, control and TV override groups', () => {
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

test('checks both generated themes without sharing mutable output', () => {
  const result = compile(source, official);
  assert.deepEqual(compile(source, official, { check: true, current: result.themes }), result);
  const changed = structuredClone(result.themes);
  changed.tv.cssVars.dark.primary = '#ffffffff';
  assert.throws(
    () => compile(source, official, { check: true, current: changed }),
    /generated themes do not match/,
  );
  assert.notStrictEqual(result.themes.desktop, result.themes.tv);
});

test('checked-in targets share one official base and contain no second control scale', async () => {
  const desktop = JSON.parse(
    await readFile(resolve(import.meta.dirname, '../../packages/ui/theme.json'), 'utf8'),
  );
  const tv = JSON.parse(
    await readFile(resolve(import.meta.dirname, '../../packages/ui/theme.tv.json'), 'utf8'),
  );
  assert.deepEqual(desktop, tv);
  assert.deepEqual(
    ['xs', 'sm', 'md', 'lg'].map((size) => desktop.cssVars.theme[`control-height-${size}`]),
    [24, 28, 32, 36],
  );
  assert.deepEqual(
    ['xs', 'sm', 'md', 'lg'].map((size) => desktop.cssVars.theme[`control-height-touch-${size}`]),
    [32, 36, 40, 48],
  );
  assert.equal(desktop.cssVars.theme['input-font-size-md-touch'], 16);
  assert.ok(Object.keys(desktop.cssVars.theme).length > 300);
});

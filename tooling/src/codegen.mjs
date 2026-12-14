import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, executable, output, pnpm, rustEnvironment } from './process.mjs';

const designFile = resolve(root, 'DESIGN.md');
const themeFiles = {
  desktop: resolve(root, 'packages/ui/theme.json'),
  tv: resolve(root, 'packages/ui/theme.tv.json'),
};
const outputFile = resolve(root, 'packages/ui/src/tokens.generated.ts');
const typeRoles = [
  'display',
  'page',
  'section',
  'title',
  'content-title',
  'body',
  'meta',
  'caption',
  'numeric',
];
const spaceNames = ['none', 'xxs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'];
const productColors = [
  'brand',
  'brand-foreground',
  'discovery-art',
  'skeleton-surface',
  'cinema',
  'cinema-foreground',
  'cinema-muted',
  'cinema-control',
  'cinema-hover',
  'cinema-active',
  'cinema-track',
  'cinema-focus',
  'cinema-transparent',
];
const drift = (message) => new Error(`Design drift: ${message}; run pnpm design:codegen`);

export async function codegen(check = false) {
  const dir = await mkdtemp(resolve(tmpdir(), 'hongguo-contract-'));
  try {
    const schema = output(executable('cargo'), [
      'run',
      '--locked',
      '--quiet',
      '-p',
      'hongguo-http-api',
      '--example',
      'openapi',
    ]);
    await writeFile(resolve(dir, 'openapi.json'), schema + '\n');
    await pnpm([
      'exec',
      'openapi-typescript',
      resolve(dir, 'openapi.json'),
      '--output',
      resolve(dir, 'generated.ts'),
    ]);
    for (const [source, target] of [
      ['openapi.json', 'contracts/openapi.json'],
      ['generated.ts', 'packages/contracts/src/generated.ts'],
    ]) {
      const generated = await readFile(resolve(dir, source), 'utf8');
      if (check) {
        let existing;
        try {
          existing = await readFile(resolve(root, target), 'utf8');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        if (generated !== existing) throw new Error(`Contract drift: ${target}; run pnpm codegen`);
      } else await writeFile(resolve(root, target), generated);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The design source uses maps only (three levels), never arbitrary YAML objects or executable tags.
export function readBlocks(source) {
  const blocks = {};
  for (const match of source.matchAll(/^```yaml\n([\s\S]*?)^```$/gm)) {
    const stack = [{ indent: -2, value: blocks }];
    for (const line of match[1].split('\n')) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const entry = line.match(/^( *)([a-z0-9-]+):(?:\s+(.*))?$/);
      if (!entry || entry[1].length % 2 || entry[1].length > 6)
        throw drift(`unsupported YAML: ${line}`);
      const [, spaces, key, raw] = entry;
      const indent = spaces.length;
      while (stack.at(-1).indent >= indent) stack.pop();
      if (stack.at(-1).indent !== indent - 2) throw drift(`invalid YAML nesting: ${key}`);
      const owner = stack.at(-1).value;
      if (Object.hasOwn(owner, key)) throw drift(`duplicate token: ${key}`);
      if (raw === undefined) {
        owner[key] = {};
        stack.push({ indent, value: owner[key] });
      } else {
        owner[key] = /^(['"]).*\1$/.test(raw)
          ? raw.slice(1, -1)
          : /^-?\d+(\.\d+)?$/.test(raw)
            ? Number(raw)
            : raw;
      }
    }
  }
  return blocks;
}

function keysOnly(value, allowed, owner) {
  if (!value || typeof value !== 'object') throw drift(`missing ${owner} block`);
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw drift(`unsupported ${owner}.${key}`);
}

/** Read the unchanged theme belonging to the exact dependency resolved by all three apps. */
export async function loadOfficialTheme(source) {
  const { official } = readBlocks(source);
  keysOnly(official, ['commit', 'theme-sha256'], 'official');
  let directory;
  for (const app of ['desktop', 'tv', 'harness']) {
    const lock = JSON.parse(await readFile(resolve(root, 'apps', app, 'nsh.lock'), 'utf8'));
    const entry = lock.packages.find(({ name }) => name === 'nsh-longbridge');
    if (
      !entry ||
      entry.commit !== official.commit ||
      !entry.dir?.startsWith('github.com/longbridge/nsh-longbridge/')
    )
      throw drift(`${app} must lock the official Longbridge commit ${official.commit}`);
    if (directory && entry.dir !== directory)
      throw drift('all apps must resolve one official theme');
    directory = entry.dir;
  }
  const file = resolve(homedir(), '.nsh/nshms', directory, 'themes/default.json');
  const bytes = await readFile(file).catch(() => {
    throw drift('official theme is not installed; run pnpm setup:workspace');
  });
  if (createHash('sha256').update(bytes).digest('hex') !== official['theme-sha256'])
    throw drift('official default theme checksum differs from the pinned design source');
  const result = spawnSync(
    executable('cargo'),
    ['run', '--quiet', '--locked', '-p', 'hongguo-theme-tokens'],
    {
      cwd: root,
      env: rustEnvironment(),
      encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  if (result.error || result.status !== 0)
    throw drift(`official theme export failed: ${result.error?.message ?? result.stderr}`);
  const exported = JSON.parse(result.stdout);
  if (createHash('sha256').update(exported.source).digest('hex') !== official['theme-sha256'])
    throw drift('Rust and CLI must use the same official token registry');
  return exported.theme;
}

/** Official defaults are immutable here; the app may add only its documented missing roles. */
export function compile(source, official, { current, check = false } = {}) {
  const blocks = readBlocks(source);
  keysOnly(
    blocks,
    ['official', 'red-product', 'red-typography', 'red-typography-tv', 'red-tv'],
    'design',
  );
  keysOnly(blocks.official, ['commit', 'theme-sha256'], 'official');
  keysOnly(blocks['red-product'], ['colors', 'spacing'], 'red-product');
  keysOnly(blocks['red-product'].spacing, spaceNames, 'red-product.spacing');
  keysOnly(blocks['red-typography'], typeRoles, 'red-typography');
  if (blocks['red-typography-tv'])
    keysOnly(blocks['red-typography-tv'], typeRoles, 'red-typography-tv');
  if (blocks['red-tv']) keysOnly(blocks['red-tv'], ['tokens'], 'red-tv');
  const theme = structuredClone(official);
  delete theme.name;
  const ratios = {};
  const known = new Set(Object.values(official.cssVars).flatMap(Object.keys));
  const fontValue = (size, owner) => {
    const reference = String(size).match(/^var\(--([a-z0-9-]+)\)$/);
    if (
      !/^\d+(\.\d+)?px$/.test(size) &&
      !(reference && typeof official.cssVars.theme[reference[1]] === 'number')
    )
      throw drift(`invalid ${owner}`);
    return reference ? `${official.cssVars.theme[reference[1]]}px` : size;
  };
  const add = (section, name, value) => {
    if (known.has(name)) throw drift(`red-product must not override official token ${name}`);
    theme.cssVars[section][name] = value;
  };
  for (const [name, value] of Object.entries(blocks['red-product'].spacing)) {
    if (!Number.isFinite(value) || value < 0)
      throw drift(`spacing.${name} must be a non-negative spacing multiplier`);
    add('theme', `space-${name}`, `${official.cssVars.theme.spacing * value}px`);
  }
  for (const name of spaceNames)
    if (!Object.hasOwn(blocks['red-product'].spacing, name)) throw drift(`missing spacing.${name}`);
  for (const [name, pair] of Object.entries(blocks['red-product'].colors ?? {})) {
    if (!productColors.includes(name)) throw drift(`unsupported red-product color ${name}`);
    keysOnly(pair, ['light', 'dark'], `color ${name}`);
    for (const appearance of ['light', 'dark']) {
      const value = pair[appearance];
      const reference = String(value).match(/^var\(--([a-z0-9-]+)\)$/);
      if (typeof value !== 'string' || (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value) && !reference))
        throw drift(`invalid color ${name}.${appearance}`);
      if (reference && !known.has(reference[1]))
        throw drift(`unknown official color ${reference[1]}`);
      add(appearance, name, reference ? official.cssVars[appearance][reference[1]] : value);
    }
  }
  for (const role of typeRoles) {
    const entry = blocks['red-typography'][role];
    keysOnly(
      entry,
      ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'font-feature'],
      `typography.${role}`,
    );
    const size = entry['font-size'];
    const fontWeight = entry['font-weight'];
    const lineHeight = entry['line-height'];
    if (![400, 500, 600].includes(fontWeight) || !Number.isFinite(lineHeight) || lineHeight < 1)
      throw drift(`invalid typography.${role} metrics`);
    add('theme', `text-${role}`, fontValue(size, `typography.${role}.font-size`));
    ratios[role] = {
      fontWeight,
      lineHeight,
      ...(entry['letter-spacing'] === undefined
        ? {}
        : { letterSpacingEm: entry['letter-spacing'] }),
      ...(entry['font-feature'] === undefined ? {} : { fontFeature: entry['font-feature'] }),
    };
  }
  const themes = { desktop: theme, tv: structuredClone(theme) };
  if (blocks['red-typography-tv']) {
    for (const role of typeRoles) {
      const entry = blocks['red-typography-tv'][role];
      if (!entry) throw drift(`missing typography-tv.${role}`);
      keysOnly(entry, ['font-size'], `typography-tv.${role}`);
      themes.tv.cssVars.theme[`text-${role}`] = fontValue(
        entry['font-size'],
        `typography-tv.${role}.font-size`,
      );
    }
  }
  for (const [name, value] of Object.entries(blocks['red-tv']?.tokens ?? {})) {
    const control = /^control-height(?:-touch)?(?:-(?:xs|sm|md|lg))?$/;
    const button = /^button-height(?:-(?:xs|sm|md|lg))?(?:-touch)?$/;
    const icon = /^icon-size-(?:xs|sm|md|lg)$/;
    if (
      (!control.test(name) && !button.test(name) && !icon.test(name)) ||
      typeof official.cssVars.theme[name] !== 'number'
    )
      throw drift(`unsupported TV token ${name}`);
    if (!Number.isFinite(value) || value < 0) throw drift(`invalid TV token ${name}`);
    themes.tv.cssVars.theme[name] = value;
  }
  if (check && JSON.stringify(current) !== JSON.stringify(themes))
    throw drift('generated themes do not match the official theme and red-product source');
  return { themes, ratios };
}

const renderType = (ratios) => {
  const lines = [
    '// Generated from DESIGN.md by tooling/src/codegen.mjs. Do not edit; run pnpm design:codegen.',
    '// Official controls own their typography; these are the app content roles.',
    '',
    'export const typeTokens = {',
  ];
  for (const role of typeRoles) {
    const r = ratios[role];
    lines.push(`  ${/^[A-Za-z_$][\w$]*$/.test(role) ? role : `'${role}'`}: {`);
    lines.push(`    fontWeight: ${r.fontWeight},`);
    lines.push(`    lineHeight: ${r.lineHeight},`);
    if (r.letterSpacingEm !== undefined) lines.push(`    letterSpacingEm: ${r.letterSpacingEm},`);
    if (r.fontFeature !== undefined) lines.push(`    fontFeature: '${r.fontFeature}',`);
    lines.push('  },');
  }
  lines.push('} as const;', '', 'export type TextRole = keyof typeof typeTokens;', '');
  return lines.join('\n');
};

export async function designTokens(check = false) {
  const source = await readFile(designFile, 'utf8');
  const official = await loadOfficialTheme(source);
  const { themes, ratios } = compile(source, official);
  const writes = [
    [themeFiles.desktop, JSON.stringify(themes.desktop, null, 2) + '\n'],
    [themeFiles.tv, JSON.stringify(themes.tv, null, 2) + '\n'],
    [outputFile, renderType(ratios)],
  ];
  const changed = [];
  for (const [file, content] of writes)
    if ((await readFile(file, 'utf8').catch(() => '')) !== content) changed.push(file);
  if (check) {
    if (changed.length)
      throw drift(`${changed.map((file) => file.replace(root + '/', '')).join(', ')} out of date`);
    return 'design tokens are up to date';
  }
  for (const [file, content] of writes) await writeFile(file, content);
  return `${writes.map(([file]) => file.replace(root + '/', '')).join(', ')} written`;
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const check = args.includes('--check');
    const positional = args.filter((arg) => arg !== '--check');
    if (positional.length > 1 || (positional[0] && positional[0] !== 'design'))
      throw new Error('Expected codegen [--check] or design [--check]');
    if (positional[0] === 'design') console.log(await designTokens(check));
    else await codegen(check);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

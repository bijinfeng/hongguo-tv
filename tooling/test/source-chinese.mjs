import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { root } from '../src/process.mjs';

const CJK = /[\u4e00-\u9fff]/;

/** Removes JS/TS comments while keeping strings and template literals intact. */
export function stripComments(source) {
  let output = '';
  let state = 'code';
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    const next = source[index + 1];
    if (state === 'code') {
      if (char === '/' && next === '/') {
        state = 'line';
        output += '  ';
        index++;
      } else if (char === '/' && next === '*') {
        state = 'block';
        output += '  ';
        index++;
      } else if (char === "'") {
        state = 'single';
        output += char;
      } else if (char === '"') {
        state = 'double';
        output += char;
      } else if (char === '`') {
        state = 'template';
        output += char;
      } else output += char;
    } else if (state === 'line') {
      if (char === '\n') {
        state = 'code';
        output += char;
      } else output += ' ';
    } else if (state === 'block') {
      if (char === '*' && next === '/') {
        state = 'code';
        output += '  ';
        index++;
      } else output += char === '\n' ? '\n' : ' ';
    } else {
      output += char;
      if (char === '\\') {
        output += next ?? '';
        index++;
        continue;
      }
      const quote = state === 'single' ? "'" : state === 'double' ? '"' : '`';
      if (char === quote) state = 'code';
    }
  }
  return output;
}

const fileTokens = new Map([['packages/app/src/watch-statistics.ts', ["'漫'", "'真人'"]]]);

const canonical = (file) => file.split('\\').join('/');

/**
 * Finds CJK text left in app/UI source. Only brands, developer diagnostics, raw technical
 * errors thrown internally and content-classification tokens are exempt; anything else is
 * user-visible copy that belongs in a locale catalog behind `t()`.
 */
export function findHardcodedChinese(source, file) {
  const normalized = canonical(file);
  const stripped = stripComments(source);
  const lines = stripped.split('\n');
  const rawLines = source.split('\n');
  const violations = [];
  for (let index = 0; index < lines.length; index++) {
    let line = lines[index];
    if (!CJK.test(line)) continue;
    for (const token of fileTokens.get(normalized) ?? []) line = line.split(token).join('');
    line = line.replace(/红果短剧|红果/g, '');
    if (!CJK.test(line)) continue;
    if (/console\.|reportFailure\(|new (?:Core)?Error\(|throw new (?:Core)?Error\(/.test(line))
      continue;
    const previous = lines.slice(Math.max(0, index - 2), index).join(' ');
    if (/new (?:Core)?Error\(/.test(previous)) continue;
    violations.push({ file: normalized, line: index + 1, text: (rawLines[index] ?? '').trim() });
  }
  return violations;
}

export async function scanSources(directories) {
  const violations = [];
  const walk = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(ts|tsx)$/.test(entry.name))
        violations.push(
          ...findHardcodedChinese(await readFile(path, 'utf8'), relative(root, path)),
        );
    }
  };
  for (const directory of directories) await walk(directory);
  return violations;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { root } from '../src/process.mjs';
import { findHardcodedChinese, scanSources } from './source-chinese.mjs';

test('scanner rejects visible Chinese literals and JSX text', () => {
  const source = `
    export function Card() {
      return <Text label="未翻译">未翻译的标题</Text>;
    }
    const episode = \`第 \${count} 集\`;
  `;
  const violations = findHardcodedChinese(source, 'packages/app/src/synthetic.tsx');
  assert.equal(violations.length, 2, JSON.stringify(violations));
  assert.deepEqual(
    violations.map((violation) => violation.line),
    [3, 5],
  );
});

test('scanner ignores comments, brands, diagnostics and raw internal errors', () => {
  const source = `
    // 中文注释
    /* 中文注释 */
    export const brand = { name: '红果', full: '红果短剧' };
    export function load() {
      console.warn('加载失败', cause);
      reportFailure('catalog', '加载分类', cause);
      if (!ok) throw new Error('原始内部错误');
      return new CoreError(
        '跨行的原始内部错误',
        'INTERNAL',
        500,
      );
    }
  `;
  assert.deepEqual(findHardcodedChinese(source, 'packages/app/src/synthetic.ts'), []);
});

test('scanner allows the content-classification tokens in watch-statistics only', () => {
  const line = "const comic = normalized.includes('漫') || normalized.includes('真人');";
  assert.deepEqual(findHardcodedChinese(line, 'packages/app/src/watch-statistics.ts'), []);
  assert.equal(findHardcodedChinese(line, 'packages/app/src/other.ts').length, 1);
});

test('application and shared UI sources keep user-visible copy in locale catalogs', async () => {
  const violations = await scanSources([
    resolve(root, 'packages/app/src'),
    resolve(root, 'packages/ui/src'),
  ]);
  assert.deepEqual(
    violations,
    [],
    violations
      .map((violation) => `${violation.file}:${violation.line}: ${violation.text}`)
      .join('\n'),
  );
});

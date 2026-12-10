import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AGENTS_MAX_BYTES,
  agentContract,
  headingSlugs,
  markdownLinks,
} from '../src/agent-contract.mjs';

test('heading slugs follow GitHub for current documentation', () => {
  const slugs = headingSlugs(
    '# 红果 · NSH\n## 9. 安全、测试与可观测性\n## 验收宿主矩阵\n## 重复\n## 重复\n',
  );
  assert.ok(slugs.has('红果--nsh'));
  assert.ok(slugs.has('9-安全测试与可观测性'));
  assert.ok(slugs.has('验收宿主矩阵'));
  assert.ok(slugs.has('重复'));
  assert.ok(slugs.has('重复-1'));
});

test('routing links skip external and same-page anchors', () => {
  assert.deepEqual(
    markdownLinks(
      '[a](./README.md) [b](https://example.com) [c](#local) [d](docs/X.md#part) ![img](a.png)',
    ),
    ['./README.md', 'docs/X.md#part', 'a.png'],
  );
});

test('the committed agent contract holds', async () => {
  await agentContract();
  assert.ok(AGENTS_MAX_BYTES <= 4096);
});

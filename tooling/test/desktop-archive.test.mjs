import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { output } from '../src/process.mjs';
import { verifyDesktopArchive } from '../src/update-manifest.mjs';

const policy = { id: 'dev.hongguo.desktop' };
const platform = 'linux-x86_64';

/** Minimal UTF-8 ZIP writer: one top-level directory plus files, deflated like NSH's. */
function zip(entries) {
  const chunks = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = text === null ? Buffer.alloc(0) : Buffer.from(text, 'utf8');
    const body = text === null ? data : deflateRawSync(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(text === null ? 0 : 8, 8);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    chunks.push(header, nameBytes, body);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x800, 8);
    entry.writeUInt16LE(text === null ? 0 : 8, 10);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, nameBytes);
    offset += header.length + nameBytes.length + body.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, central, end]);
}

/** `nsh package`'s output: one directory, the executable, and the bundle's app.json. */
async function archive({ bundle = '红果', executable = 'App', id = policy.id, mode = 0o755 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'hongguo-archive-test-'));
  const app = join(dir, bundle);
  await mkdir(join(app, 'nsh'), { recursive: true });
  if (id !== null) await writeFile(join(app, 'nsh', 'app.json'), JSON.stringify({ id }));
  if (executable !== null) {
    await writeFile(join(app, executable), 'binary');
    await output('chmod', [mode.toString(8), join(app, executable)]);
  }
  const file = join(dir, `${bundle}.tar.gz`);
  output('tar', ['-C', dir, '-czf', file, bundle]);
  return file;
}

test('desktop archive verification accepts the bundle NSH stages', async () => {
  assert.equal(verifyDesktopArchive({ archive: await archive(), platform, policy }), '红果');
});

test('desktop archive verification rejects what the updater would refuse to stage', async () => {
  for (const [options, message] of [
    [{ executable: null }, /has no executable/],
    // The updater refuses a staged Unix executable without an execute bit.
    [{ mode: 0o644 }, /has no executable/],
    [{ id: 'other.app' }, /holds other.app/],
    [{ id: null }, /no readable bundle/],
  ]) {
    await assert.rejects(
      async () => verifyDesktopArchive({ archive: await archive(options), platform, policy }),
      message,
    );
  }
  await assert.rejects(
    async () =>
      verifyDesktopArchive({ archive: await archive(), platform: 'android-arm64', policy }),
    /Unsupported desktop platform/,
  );
});

test('Windows zip verification preserves NSH UTF-8 entry names', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hongguo-archive-windows-test-'));
  const app = join(dir, '红果');
  await mkdir(join(app, 'nsh'), { recursive: true });
  await writeFile(join(app, 'nsh', 'app.json'), JSON.stringify({ id: policy.id }));
  await writeFile(join(app, '红果.exe'), 'binary');
  const file = join(dir, '红果.zip');
  // Write the ZIP ourselves rather than with a host tool: the C locale's `tar`/`zip`
  // would store `红果` in the console code page, which is the bug this guards against.
  writeFileSync(
    file,
    zip({
      '红果/': null,
      '红果/红果.exe': 'binary',
      '红果/nsh/app.json': JSON.stringify({ id: policy.id }),
    }),
  );
  assert.equal(verifyDesktopArchive({ archive: file, platform: 'windows-x86_64', policy }), '红果');
});

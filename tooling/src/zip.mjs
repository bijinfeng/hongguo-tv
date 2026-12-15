import { inflateRawSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const signature = 0x06054b50;
const central = 0x02014b50;
const local = 0x04034b50;

function endOfCentralDirectory(bytes) {
  // The comment is at most 65535 bytes, so the directory end is in that tail.
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset -= 1)
    if (bytes.readUInt32LE(offset) === signature) return offset;
  throw new Error('Not a ZIP archive: no end of central directory');
}

/**
 * Extract a ZIP with Node's own zlib instead of a host tool. Windows' bundled `tar.exe`
 * decodes entry names with the console code page, so on an English runner `红果.exe`
 * becomes unreadable and extraction fails; ZIP names here are UTF-8 by specification.
 */
export function extractZip(bytes, into) {
  const end = endOfCentralDirectory(bytes);
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(offset) !== central) throw new Error('Corrupt ZIP central directory');
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const compressed = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    offset += 46 + nameLength + extraLength + commentLength;

    const path = posix.normalize(name.replaceAll('\\', '/'));
    if (path.startsWith('../') || path.includes('/../') || posix.isAbsolute(path))
      throw new Error(`ZIP entry escapes the archive: ${name}`);
    const destination = join(into, ...path.split('/').filter(Boolean));
    if (name.endsWith('/') || !path.split('/').pop()) {
      mkdirSync(destination, { recursive: true });
      continue;
    }

    if (bytes.readUInt32LE(localOffset) !== local) throw new Error(`Corrupt ZIP entry: ${name}`);
    const start =
      localOffset +
      30 +
      bytes.readUInt16LE(localOffset + 26) +
      bytes.readUInt16LE(localOffset + 28);
    const stored = bytes.subarray(start, start + compressed);
    const data = flags & 0x1 ? raiseEncrypted(name) : inflate(method, stored, compressed, name);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, data);
  }
}

function raiseEncrypted(name) {
  throw new Error(`Encrypted ZIP entries are not supported: ${name}`);
}

function inflate(method, stored, size, name) {
  if (method === 0) return Buffer.from(stored);
  if (method === 8) return inflateRawSync(stored);
  throw new Error(`Unsupported ZIP compression ${method}: ${name}`);
}

export function extractZipFile(file, into) {
  extractZip(readFileSync(file), into);
}

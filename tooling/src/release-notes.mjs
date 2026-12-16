import { readFile } from 'node:fs/promises';

export const maxReleaseNotesBytes = 16 * 1024;

/** Read the one generated Markdown artifact shared by GitHub and the updater. */
export async function readReleaseNotesFile(path) {
  const markdown = await readFile(path, 'utf8');
  if (Buffer.byteLength(markdown) > maxReleaseNotesBytes)
    throw new Error(`Release notes exceed ${maxReleaseNotesBytes} bytes`);
  if (
    !markdown.startsWith('## 本版更新\n') ||
    !/^### \S/m.test(markdown) ||
    !/^- \S/m.test(markdown)
  )
    throw new Error('Release notes must contain a generated user-facing group');
  return markdown;
}

import { open as openApp, type OpenOptions } from 'nsh/test';

/** Component suites assert the Chinese defaults; keep their locale deterministic. */
export function open(entry: string, options?: OpenOptions | null) {
  return openApp(entry, { locale: 'zh-CN', ...(options ?? {}) });
}

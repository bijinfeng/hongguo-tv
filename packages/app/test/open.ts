import { open as openApp, type OpenOptions } from 'nsh/test';

/**
 * Existing page suites assert the Chinese copy. Pin the locale so headless and native suites do
 * not follow the machine's language; a localization test passes its own `locale` to override
 * this. The Web browser screenshot sweeps also pin the stored language explicitly.
 */
export function open(entry: string, options?: OpenOptions | null) {
  return openApp(entry, { locale: 'zh-CN', ...(options ?? {}) });
}

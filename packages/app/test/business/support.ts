import { locale } from 'nsh';
import { setLocale } from 'nsh/i18n';

export function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

export async function settle(passes = 12) {
  for (let pass = 0; pass < passes; pass++) await Promise.resolve();
}

export async function rejection(promise: PromiseLike<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

/**
 * Pins the catalog language for copy assertions, then restores the runtime locale. The
 * headless runtime follows the host language, so localized copy must choose its language.
 */
export async function withLocale<T>(language: 'zh' | 'en', run: () => T | Promise<T>): Promise<T> {
  const previous = locale();
  setLocale(language);
  try {
    return await run();
  } finally {
    setLocale(previous);
  }
}

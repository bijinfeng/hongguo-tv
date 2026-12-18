import { setLocale, t, type TranslationKey } from 'nsh/i18n';

/** The language the app shows: the device's own, or one of the packaged catalogs. */
export type LanguagePreference = 'system' | 'zh' | 'en';

export const LANGUAGE_PREFERENCES: LanguagePreference[] = ['system', 'zh', 'en'];
export const SUPPORTED_LANGUAGES = ['zh', 'en'] as const;

/** Applies a saved preference to the surface: `system` follows the user's languages again. */
export function applyLanguage(value: LanguagePreference): void {
  setLocale(value === 'system' ? null : value);
}

/** Text resolved at render time; language switches update stored messages in place. */
export type LocalizedParam = string | number | LocalizedText;

export type LocalizedText = {
  key: TranslationKey;
  params?: Record<string, LocalizedParam>;
};

export function text(key: TranslationKey, params?: LocalizedText['params']): LocalizedText {
  return { key, params };
}

const resolveParam = (value: LocalizedParam): string | number =>
  typeof value === 'object' ? resolveText(value) : value;

/** Resolves a stored descriptor in the language currently shown; undefined renders as nothing. */
export function resolveText(value: LocalizedText | undefined): string {
  if (!value) return '';
  const params = value.params
    ? Object.fromEntries(
        Object.entries(value.params).map(([name, param]) => [name, resolveParam(param)]),
      )
    : undefined;
  return t(value.key, params as never);
}

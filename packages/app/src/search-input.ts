import { text, type LocalizedText } from './i18n';

// Ordinary queries reject the same C0/C1 controls as the Rust boundary.
// oxlint-disable-next-line no-control-regex
const controls = /[\u0000-\u001f\u007f-\u009f]/;

/** Match Rust's Unicode whitespace without silently stripping non-whitespace BOMs. */
export const trimSearchInput = (value: string) =>
  value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');

export function validateSearchInput(value: string): {
  query: string;
  error: LocalizedText | undefined;
} {
  if (controls.test(value)) return { query: '', error: text('search.validation.controlChars') };
  const query = trimSearchInput(value.replace(/\p{White_Space}+/gu, ' '));
  if (!query) return { query: '', error: undefined };
  if ([...query].length > 80 || query.length > 100)
    return { query: '', error: text('search.validation.tooLong') };
  return { query, error: undefined };
}

export const suggestionInput = (value: string) => {
  const query = trimSearchInput(value);
  return !controls.test(query) && [...query].length <= 100 ? query : '';
};

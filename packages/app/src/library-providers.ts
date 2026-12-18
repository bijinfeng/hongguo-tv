import { t } from 'nsh/i18n';
import { providerId } from './content-identity';

export type ProviderFilterOption = { value: string; title: string };

type ProviderEntry = { drama: { provider_id?: string } };

/**
 * A library's source filter is derived from its retained records, not only from the enabled
 * registry: a disabled source keeps its rows visible and selectable while its items stay closed.
 */
export function libraryProviderView<T extends ProviderEntry>(
  entries: T[],
  selected: string,
  name: (provider: string) => string,
) {
  const ids = Array.from(new Set(entries.map((entry) => providerId(entry.drama))));
  const options: ProviderFilterOption[] =
    ids.length <= 1
      ? ids.map((id) => ({ value: id, title: name(id) }))
      : [
          { value: 'all', title: t('library.filter.allSources') },
          ...ids.map((id) => ({ value: id, title: name(id) })),
        ];
  const value =
    options.length <= 1
      ? (options[0]?.value ?? 'all')
      : selected === 'all' || options.some((option) => option.value === selected)
        ? selected
        : 'all';
  return {
    options,
    value,
    entries:
      value === 'all' ? entries : entries.filter((entry) => providerId(entry.drama) === value),
    filtered: options.length > 1 && value !== 'all',
    canClearAll: options.length <= 1 || value === 'all',
  };
}

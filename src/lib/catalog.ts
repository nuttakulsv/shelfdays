import { ApiError } from './validation.ts';
import defaults from '../data/locales.json' with { type: 'json' };

import { describe, localeTags, sample } from './locale-defaults.ts';

export { localeTags };

export const numberingSystems: readonly string[] = Intl.supportedValuesOf('numberingSystem');

export function withNumbering(locale: string, input?: unknown): string {
  if (input === undefined) {
    const system = new Intl.Locale(locale).numberingSystem;
    if (!system || numberingSystems.includes(system)) return locale;
  }
  if (typeof input !== 'string' || !numberingSystems.includes(input)) {
    throw new ApiError(422,
      'INVALID_NUMBERING_SYSTEM',
      'Use a numbering_system supported by Intl.',
      'numbering_system',
    );
  }
  return new Intl.Locale(locale, { numberingSystem: input }).toString();
}

// Loading native display names for every language at once is expensive on a cold Worker.
const catalog: Record<string, ReturnType<typeof describe>> = defaults.entries;
const overrides: Record<string, number[]> = defaults.overrides;
const positions = new Map(Object.keys(catalog).map((tag, i) => [tag, i]));
export function localeCatalog(locale: string) {
  const localized = new Intl.DisplayNames(locale, { type: 'language' });
  const override = new Intl.Locale(locale).numberingSystem;
  return {
    locale,
    locales: localeTags.map((tag) => {
      const entry = catalog[tag] ?? describe(tag);
      const index = override ? overrides[override]?.[positions.get(tag) ?? -1] : undefined;
      return {
        ...entry,
        name: localized.of(tag.split('-u-')[0]) ?? tag,
        ...(override ? index === undefined ? sample(tag, override)
          : { numbering_system: override, sample_number: defaults.samples[index] } : {}),
      };
    }),
  };
}

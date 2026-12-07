import type {Locale} from './catalog.js';

// ISO 3166-2 subdivisions with a reviewed regional reading default. Other
// subdivisions keep the country-level language negotiation.
const defaults: ReadonlyMap<string, Locale> = new Map<string, Locale>([
  ['CA-QC', 'fr'],
  ['BE-VLG', 'nl'],
  ['CH-AG', 'de'], ['CH-AI', 'de'], ['CH-AR', 'de'], ['CH-BL', 'de'], ['CH-BS', 'de'],
  ['CH-GL', 'de'], ['CH-LU', 'de'], ['CH-NW', 'de'], ['CH-OW', 'de'], ['CH-SG', 'de'],
  ['CH-SH', 'de'], ['CH-SO', 'de'], ['CH-SZ', 'de'], ['CH-TG', 'de'], ['CH-UR', 'de'],
  ['CH-ZG', 'de'], ['CH-ZH', 'de'],
  ['CH-GE', 'fr'], ['CH-JU', 'fr'], ['CH-NE', 'fr'], ['CH-VD', 'fr'], ['CH-TI', 'it'],
  ['IN-AP', 'te'], ['IN-TG', 'te'], ['IN-TN', 'ta'], ['IN-WB', 'bn'],
]);

export function regionalReadingLocale(country: unknown, region: unknown): Locale | null {
  if (typeof country !== 'string' || !/^[A-Z]{2}$/u.test(country)
      || typeof region !== 'string' || !/^[A-Z0-9]{1,3}$/u.test(region)) return null;
  return defaults.get(country + '-' + region) ?? null;
}

export const LANGUAGES = [
  { code: 'en', name: 'English', flag: 'gb', locale: 'en' },
  { code: 'es', name: 'Español', flag: 'es', locale: 'es' },
  { code: 'pt', name: 'Português (Brasil)', flag: 'br', locale: 'pt-BR' },
  { code: 'pt-PT', name: 'Português (Portugal)', flag: 'pt', locale: 'pt-PT' },
  { code: 'it', name: 'Italiano', flag: 'it', locale: 'it' },
  { code: 'de', name: 'Deutsch', flag: 'de', locale: 'de' },
  { code: 'fr', name: 'Français', flag: 'fr', locale: 'fr' },
  { code: 'ru', name: 'Русский', flag: 'ru', locale: 'ru' },
] as const;

export type Language = (typeof LANGUAGES)[number]['code'];

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language.code === value);
}

export function languageMetadata(code: Language): (typeof LANGUAGES)[number] {
  return LANGUAGES.find((language) => language.code === code)!;
}

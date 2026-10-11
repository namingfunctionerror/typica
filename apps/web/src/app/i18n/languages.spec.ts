import { describe, expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';
import es from './es.json';
import pt from './pt.json';
import ptPT from './pt-PT.json';
import itDictionary from './it.json';
import de from './de.json';
import fr from './fr.json';
import { isLanguage, LANGUAGES } from './languages';

function flatten(dictionary: object, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(dictionary).flatMap(([key, value]) =>
      typeof value === 'string'
        ? [[`${prefix}${key}`, value]]
        : Object.entries(flatten(value, `${prefix}${key}.`)),
    ),
  );
}

describe('interface translations', () => {
  const dictionaries = { en, ru, es, pt, 'pt-PT': ptPT, it: itDictionary, de, fr };
  const source = flatten(en);
  const placeholders = (text: string) =>
    [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();

  it.each(LANGUAGES)('provides every translated key and placeholder in $code', ({ code }) => {
    const dictionary = flatten(dictionaries[code]);
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(source).sort());
    for (const [key, value] of Object.entries(dictionary)) {
      expect(value.trim(), `${code}.${key}`).not.toBe('');
      expect(placeholders(value), `${code}.${key}`).toEqual(placeholders(source[key]));
    }
  });

  it.each([null, undefined, '', 'EN', 'pt-BR', 'ja', '__proto__', {}, 7])(
    'rejects unsupported language preference %s',
    (value) => expect(isLanguage(value)).toBe(false),
  );
});

import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../../i18n/languages';
import { generateWords, WORDS } from './word-generator';

describe('timed word generation', () => {
  it.each(LANGUAGES.map(({ code }) => code))('provides plain offline words for %s', (language) => {
    expect(WORDS[language].length).toBeGreaterThan(90);
    const generated = generateWords({ language, numbers: false, punctuation: false });
    expect(generated.text.split(' ')).toHaveLength(40);
    expect(generated.text).toMatch(/^[\p{L} ]+$/u);
    expect(generated.text.split(' ').every((word) => WORDS[language].includes(word))).toBe(true);
  });

  it.each([
    { numbers: false, punctuation: false },
    { numbers: true, punctuation: false },
    { numbers: false, punctuation: true },
    { numbers: true, punctuation: true },
  ])('keeps number and punctuation options independent: %j', (options) => {
    const generated = generateWords({ language: 'en', ...options }, 40, '', () => 0.5);
    expect(/\d/u.test(generated.text)).toBe(options.numbers);
    expect(/[^\p{L}\d ]/u.test(generated.text)).toBe(options.punctuation);
  });

  it('avoids adjacent duplicate words even when randomness repeats across batches', () => {
    const options = { language: 'en', numbers: false, punctuation: false } as const;
    const first = generateWords(options, 5, '', () => 0);
    const second = generateWords(options, 5, first.lastWord, () => 0);
    const words = `${first.text} ${second.text}`.split(' ');
    expect(words.every((word, index) => word !== words[index - 1])).toBe(true);
  });
});

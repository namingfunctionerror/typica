import { describe, expect, it } from 'vitest';
import { preparePracticeText } from './prepare-practice-text';
import { DEFAULT_PRACTICE_TEXT, PRACTICE_TEXTS } from './practice-texts';

describe('practice text catalog', () => {
  it('includes the complete bilingual collection with unique IDs and passages', () => {
    expect(PRACTICE_TEXTS).toHaveLength(100);
    expect(new Set(PRACTICE_TEXTS.map(({ id }) => id)).size).toBe(100);
    expect(new Set(PRACTICE_TEXTS.map(({ text }) => text)).size).toBe(100);
    expect(PRACTICE_TEXTS.find(({ id }) => id === 'ru-001')?.text).toBe(DEFAULT_PRACTICE_TEXT);

    for (const language of ['en', 'ru'] as const) {
      const texts = PRACTICE_TEXTS.filter((passage) => passage.language === language);

      expect(texts).toHaveLength(50);
      expect(texts.filter(({ source }) => source.kind === 'literature')).toHaveLength(10);
      expect(texts.map(({ id }) => id).sort()).toEqual(
        Array.from(
          { length: 50 },
          (_, index) => `${language}-${String(index + 1).padStart(3, '0')}`,
        ),
      );
    }

    for (const { title, text, source } of PRACTICE_TEXTS) {
      expect(title.trim().length).toBeGreaterThan(0);
      expect(text.length).toBeGreaterThanOrEqual(250);
      expect(text.length).toBeLessThanOrEqual(650);

      if (source.kind === 'literature') {
        expect(source.author.trim().length).toBeGreaterThan(0);
        expect(source.work.trim().length).toBeGreaterThan(0);
        expect(new URL(source.url).protocol).toBe('https:');
      }
    }
  });
});

describe('practice text preparation', () => {
  it('preserves authored spelling, both cases of ё, and decomposed Unicode', () => {
    const text = 'Ёжик, ещё е\u0308лка и Е\u0308лка. café 👩🏽‍💻\n';
    expect(preparePracticeText(text)).toBe(text);
  });
});

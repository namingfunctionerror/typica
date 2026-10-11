import { describe, expect, it } from 'vitest';
import { preparePracticeText } from './prepare-practice-text';
import { DEFAULT_PRACTICE_TEXT, PRACTICE_TEXTS } from './practice-texts';
import { LANGUAGES } from '../../../i18n/languages';
import catalog from '../../../../../../../data/catalog.json';
import de from '../../../i18n/de.json';
import en from '../../../i18n/en.json';
import es from '../../../i18n/es.json';
import fr from '../../../i18n/fr.json';
import itTranslations from '../../../i18n/it.json';
import pt from '../../../i18n/pt.json';
import ptPortugal from '../../../i18n/pt-PT.json';
import ru from '../../../i18n/ru.json';

describe('practice text catalog', () => {
  it('includes 400 sourced classics with unique IDs and passages', () => {
    expect(PRACTICE_TEXTS).toHaveLength(400);
    expect(new Set(PRACTICE_TEXTS.map(({ id }) => id)).size).toBe(400);
    expect(new Set(PRACTICE_TEXTS.map(({ text }) => text)).size).toBe(400);
    expect(PRACTICE_TEXTS.find(({ id }) => id === 'ru-001')?.text).toBe(DEFAULT_PRACTICE_TEXT);

    for (const { code: language } of LANGUAGES) {
      const texts = PRACTICE_TEXTS.filter(
        (passage) => passage.category === 'classics' && passage.language === language,
      );

      expect(texts).toHaveLength(50);
      expect(new Set(texts.map(({ source }) => source.author)).size).toBeGreaterThanOrEqual(5);
      expect(new Set(texts.map(({ source }) => source.url)).size).toBeGreaterThanOrEqual(5);
      expect(texts.every(({ source }) => source.kind === 'literature')).toBe(true);
      expect(texts.map(({ id }) => id).sort()).toEqual(
        Array.from(
          { length: 50 },
          (_, index) => `${language}-${String(index + 1).padStart(3, '0')}`,
        ),
      );
    }

    for (const { title, text, source, category, tags } of PRACTICE_TEXTS) {
      expect(title.trim().length).toBeGreaterThan(0);
      expect(text.length).toBeGreaterThanOrEqual(250);
      expect(text.length).toBeLessThanOrEqual(700);
      expect(text).not.toMatch(/Project Gutenberg|\[\d+\]|\uFFFD|\u00AD/);
      expect(tags.length).toBeGreaterThan(0);
      expect(tags.every((tag) => /^[a-z][a-z0-9-]*$/.test(tag))).toBe(true);
      expect(new Set(tags).size).toBe(tags.length);

      expect(source.kind).toBe('literature');
      expect(category).toBe('classics');
      expect(source.author.trim().length).toBeGreaterThan(0);
      expect(source.work.trim().length).toBeGreaterThan(0);
      expect(new URL(source.url).protocol).toBe('https:');
    }
  });

  it('keeps separate catalog identities for Brazilian and European Portuguese', () => {
    expect(catalog.languages.map(({ code }) => code).sort()).toEqual(
      LANGUAGES.map(({ code }) => code).sort(),
    );
    expect(catalog.languages.find(({ code }) => code === 'pt')?.nativeName).toBe(
      'Português (Brasil)',
    );
    expect(catalog.languages.find(({ code }) => code === 'pt-PT')?.nativeName).toBe(
      'Português (Portugal)',
    );
  });

  it('has readable category and tag labels in every interface language', () => {
    for (const translation of [en, ru, es, pt, ptPortugal, itTranslations, de, fr]) {
      const tags: Record<string, string> = translation.catalog.tags;
      for (const passage of PRACTICE_TEXTS) {
        expect(
          (translation.catalog.categories as Record<string, string>)[passage.category],
        ).toBeTruthy();
        for (const tag of passage.tags) expect(tags[tag], tag).toBeTruthy();
      }
    }
  });

  it('retains representative native characters in the added languages', () => {
    const expectedCharacters = {
      es: 'ñáéíóúü¿¡',
      pt: 'ãõçáàéêóôú',
      'pt-PT': 'ãõçáàéêíóôú',
      it: 'àèìòù',
      de: 'äöüß',
      fr: 'àâçéèêîôùûœ',
    };

    for (const [language, characters] of Object.entries(expectedCharacters)) {
      const corpus = PRACTICE_TEXTS.filter((passage) => passage.language === language)
        .map(({ text }) => text)
        .join('');
      for (const character of characters)
        expect(corpus, `${language}: ${character}`).toContain(character);
    }
  });
});

describe('practice text preparation', () => {
  it('preserves authored spelling, both cases of ё, and decomposed Unicode', () => {
    const text = 'Ёжик, ещё е\u0308лка и Е\u0308лка. café 👩🏽‍💻\n';
    expect(preparePracticeText(text)).toBe(text);
  });
});

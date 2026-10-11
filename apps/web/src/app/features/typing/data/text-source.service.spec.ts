import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextSourceService } from './text-source.service';
import { PRACTICE_TEXTS } from './practice-texts';

describe('practice text selection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('selects every passage in the requested language and skips the current passage', () => {
    const source = new TextSourceService();
    source.setTexts(PRACTICE_TEXTS);
    const random = vi.spyOn(Math, 'random');

    for (const language of ['en', 'ru', 'es', 'pt', 'pt-PT', 'it', 'de', 'fr'] as const) {
      const texts = source.getTexts(language).filter(({ category }) => category === 'classics');
      const excluded = texts[12].id;
      const alternatives = texts.filter(({ id }) => id !== excluded);
      const selectedIds = alternatives.map((_, index) => {
        random.mockReturnValue((index + 0.5) / alternatives.length);
        return source.getRandomText(language, excluded).id;
      });

      expect(selectedIds).toEqual(alternatives.map(({ id }) => id));
      expect(selectedIds).not.toContain(excluded);
    }
  });

  it('can select the first and last passage when no current passage is excluded', () => {
    const source = new TextSourceService();
    source.setTexts(PRACTICE_TEXTS);
    const texts = source.getTexts('en').filter(({ category }) => category === 'classics');
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);

    expect(source.getRandomText('en')).toBe(texts[0]);
    random.mockReturnValue(0.999999);
    expect(source.getRandomText('en', 'ru-001')).toBe(texts.at(-1));
  });

  it('exposes only the 50 literary passages in the requested language', () => {
    const source = new TextSourceService();
    source.setTexts(PRACTICE_TEXTS);
    for (const language of ['ru', 'en', 'es', 'pt', 'pt-PT', 'it', 'de', 'fr'] as const) {
      const texts = source.getTexts(language);
      expect(texts).toHaveLength(50);
      expect(texts.every((text) => text.language === language)).toBe(true);
      expect(texts.every((text) => text.source.kind === 'literature')).toBe(true);
    }
  });

  it('resolves an unavailable preference to the current, English, or first available language', () => {
    const source = new TextSourceService();
    source.setTexts(PRACTICE_TEXTS.filter((text) => text.language !== 'pt-PT'));
    expect(source.resolveLanguage('pt-PT', 'pt')).toBe('pt');
    expect(source.resolveLanguage('pt-PT')).toBe('en');
    expect(source.resolveLanguage('de', 'pt')).toBe('de');
    source.setTexts(PRACTICE_TEXTS.filter((text) => text.language === 'ru'));
    expect(source.resolveLanguage('pt-PT')).toBe('ru');
    expect(source.languages()).toEqual(['ru']);
  });

  it('can sample a category and literary tag while excluding the current passage', () => {
    const source = new TextSourceService();
    source.setTexts(PRACTICE_TEXTS);
    const random = vi.spyOn(Math, 'random');
    const texts = source.getTexts('ru').filter(({ tags }) => tags.includes('nature'));
    const excluded = texts[0].id;
    const alternatives = texts.filter(({ id }) => id !== excluded);
    const selected = alternatives.map((_, index) => {
      random.mockReturnValue((index + 0.5) / alternatives.length);
      return source.getRandomText('ru', excluded, 'classics', 'nature').id;
    });
    expect(selected).toEqual(alternatives.map(({ id }) => id));
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextSourceService } from './text-source.service';

describe('practice text selection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('selects every passage in the requested language and skips the current passage', () => {
    const source = new TextSourceService();
    const random = vi.spyOn(Math, 'random');

    for (const language of ['en', 'ru'] as const) {
      const texts = source.getTexts(language);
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
    const texts = source.getTexts('en');
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);

    expect(source.getRandomText('en')).toBe(texts[0]);
    random.mockReturnValue(0.999999);
    expect(source.getRandomText('en', 'ru-001')).toBe(texts.at(-1));
  });
});

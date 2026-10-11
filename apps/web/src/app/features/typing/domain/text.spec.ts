import { describe, expect, it } from 'vitest';
import { charactersMatch, MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from './text';

describe('custom exercise text', () => {
  it('segments visible graphemes without splitting emoji or combining marks', () => {
    expect(segmentText('А👩🏽‍💻е\u0301🇧🇷')).toEqual(['А', '👩🏽‍💻', 'е\u0301', '🇧🇷']);
  });

  it('normalizes line endings while preserving tabs, newlines, and repeated spaces', () => {
    const prepared = prepareCustomText('  Первая\tстрока\r\n\rВторая  \n');

    expect(prepared.text).toBe('  Первая\tстрока\n\nВторая  \n');
    expect(prepared.characters.join('')).toBe(prepared.text);
    expect(prepared.wasTruncated).toBe(false);
    expect(prepared.originalLength).toBe(prepared.characters.length);
  });

  it.each([1_999, 2_000, 2_001])(
    'applies the limit to %i graphemes, not UTF-16 units',
    (length) => {
      const prepared = prepareCustomText('👩🏽‍💻'.repeat(length));
      const expectedLength = Math.min(length, MAX_CUSTOM_TEXT_LENGTH);

      expect(prepared.originalLength).toBe(length);
      expect(prepared.characters).toHaveLength(expectedLength);
      expect(prepared.text).toBe('👩🏽‍💻'.repeat(expectedLength));
      expect(prepared.wasTruncated).toBe(length > MAX_CUSTOM_TEXT_LENGTH);
    },
  );

  it('preserves whitespace-only input so the UI can report validation without silent trimming', () => {
    expect(prepareCustomText(' \t\r\n  ').text).toBe(' \t\n  ');
    expect(prepareCustomText('').characters).toEqual([]);
  });
});

describe('character matching', () => {
  it.each([
    ['е', 'ё', true],
    ['Е', 'Ё', true],
    ['е', 'е\u0308', true],
    ['Е', 'Е\u0308', true],
    ['ё', 'е', false],
    ['Ё', 'Е', false],
    ['е\u0308', 'е', false],
    ['е', 'Ё', false],
    ['Е', 'ё', false],
    ['e', 'ё', false],
    ['ё', 'ё', true],
    ['e\u0301', 'é', true],
    ['n\u0303', 'ñ', true],
    ['a\u0303', 'ã', true],
    ['c\u0327', 'ç', true],
    ['u\u0308', 'ü', true],
    ['E\u0300', 'È', true],
    ['o\u0302', 'ô', true],
    ['u', 'ü', false],
    ['n', 'ñ', false],
    ['e', 'é', false],
    ['ss', 'ß', false],
    ['oe', 'œ', false],
  ])('matches %s against %s as %s', (actual, expected, matches) => {
    expect(charactersMatch(actual, expected)).toBe(matches);
  });
});

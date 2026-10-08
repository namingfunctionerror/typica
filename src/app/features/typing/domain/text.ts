export const MAX_CUSTOM_TEXT_LENGTH = 2_000;

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export interface PreparedCustomText {
  readonly text: string;
  readonly characters: string[];
  readonly wasTruncated: boolean;
  readonly originalLength: number;
}

export function segmentText(text: string): string[] {
  return Array.from(graphemeSegmenter.segment(text), ({ segment }) => segment);
}

export function prepareCustomText(raw: string): PreparedCustomText {
  const normalizedText = raw.replace(/\r\n?/g, '\n');
  const originalCharacters = segmentText(normalizedText);
  const characters = originalCharacters.slice(0, MAX_CUSTOM_TEXT_LENGTH);

  return {
    text: characters.join(''),
    characters,
    wasTruncated: originalCharacters.length > MAX_CUSTOM_TEXT_LENGTH,
    originalLength: originalCharacters.length,
  };
}

export function charactersMatch(actual: string, expected: string): boolean {
  const normalizedActual = actual.normalize('NFC');
  const normalizedExpected = expected.normalize('NFC');
  return (
    normalizedActual === normalizedExpected ||
    (normalizedActual === 'е' && normalizedExpected === 'ё') ||
    (normalizedActual === 'Е' && normalizedExpected === 'Ё')
  );
}

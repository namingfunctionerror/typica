import { describe, expect, it } from 'vitest';
import { PRACTICE_TEXTS } from '../data/practice-texts';
import {
  assessCatalogText,
  assessText,
  MIN_ASSESSMENT_LENGTH,
  TEXT_ASSESSMENT_VERSION,
} from './text-assessment';

const prose =
  'A quiet morning brings time to read a book, open the window, and watch the light move across the room. ';

describe('versioned text assessment', () => {
  it('rates exactly 300 graphemes and retains length metadata below the minimum', () => {
    const text = 'ab '.repeat(100);
    expect(MIN_ASSESSMENT_LENGTH).toBe(300);
    expect(assessText(text)).toMatchObject({
      version: TEXT_ASSESSMENT_VERSION,
      characterCount: 300,
      status: 'rated',
      language: 'en',
      profile: 'en-us-qwerty',
      lengthBand: 'short',
    });
    expect(assessText(text.slice(1))).toMatchObject({
      characterCount: 299,
      status: 'too-short',
      reason: 'too-short',
      difficulty: null,
      difficultyBand: null,
      lengthBand: 'short',
    });
  });

  it('ranks existing short catalogue excerpts without relaxing validation for pasted texts', () => {
    const text = prose.repeat(2);
    expect(assessText(text).status).toBe('too-short');
    expect(assessCatalogText(text)).toMatchObject({
      status: 'rated',
      characterCount: text.length,
      lengthBand: 'short',
    });
    expect(assessCatalogText('')).toMatchObject({ status: 'unsupported', reason: 'no-letters' });
    expect(assessCatalogText('🦊')).toMatchObject({ status: 'unsupported', difficulty: null });
  });

  it.each([
    [499, 'short'],
    [500, 'medium'],
    [799, 'medium'],
    [800, 'long'],
    [1_199, 'long'],
    [1_200, 'extended'],
    [2_001, 'extended'],
  ])('assigns %i graphemes to %s without truncating', (length, band) => {
    const assessment = assessText(prose.repeat(30).slice(0, length));
    expect(assessment.characterCount).toBe(length);
    expect(assessment.lengthBand).toBe(band);
    expect(assessment.status).toBe('rated');
  });

  it('counts emoji and combining sequences as whole graphemes and reports original unsupported text', () => {
    const assessment = assessText('ab '.repeat(99) + '👩🏽‍💻e\u0301🇧🇷');
    expect(assessment.characterCount).toBe(300);
    expect(assessment).toMatchObject({
      status: 'unsupported',
      reason: 'unsupported-characters',
      difficulty: null,
      unsupportedCharacters: ['👩🏽‍💻', 'e\u0301', '🇧🇷'],
    });
  });

  it('uses NFC and the accepted е-for-ё input without changing text length or difficulty', () => {
    const exact = assessText('Ёлка растёт возле реки. '.repeat(20));
    const canonical = assessText('Е\u0308лка расте\u0308т возле реки. '.repeat(20));
    const accepted = assessText('Елка растет возле реки. '.repeat(20));
    expect(exact).toEqual(canonical);
    expect(exact).toEqual(accepted);
    expect(exact.status).toBe('rated');
    expect(exact.profile).toBe('ru-pc-jcuken');
  });

  it('requires Shift for Russian commas and not English commas', () => {
    const english = assessText('ab,'.repeat(100));
    const russian = assessText('аб,'.repeat(100));
    expect(english.features!.symbolRatio).toBeCloseTo(1 / 3);
    expect(russian.features!.symbolRatio).toBeCloseTo(1 / 3);
    expect(english.features!.shiftRatio).toBe(0);
    expect(russian.features!.shiftRatio).toBeCloseTo(1 / 3);
    expect(russian.difficulty!).toBeGreaterThan(english.difficulty!);
  });

  it('distinguishes opposite-hand Shift switches and allows Shift to remain held over spaces', () => {
    const oneHand = assessText('A B '.repeat(75));
    const twoHands = assessText('A J '.repeat(75));
    expect(oneHand.features!.shiftRatio).toBe(0.5);
    expect(twoHands.features!.shiftRatio).toBe(0.5);
    expect(oneHand.features!.modifierSwitchRatio).toBe(0);
    expect(twoHands.features!.modifierSwitchRatio).toBeGreaterThan(0.4);
  });

  it('counts different keys on one finger, excluding repeated presses of the same key', () => {
    const repeatedKey = assessText('aa oo '.repeat(50));
    const movedFinger = assessText('az oo '.repeat(50));
    expect(repeatedKey.features!.sameFingerRatio).toBe(0);
    expect(movedFinger.features!.sameFingerRatio).toBeCloseTo(50 / 299);
  });

  it('recognizes concentrated difficult sequences separately from their overall frequency', () => {
    const clustered = assessText('A!'.repeat(50) + 'go '.repeat(100));
    const distributed = assessText('A!go go '.repeat(50));
    expect(clustered.characterCount).toBe(distributed.characterCount);
    expect(clustered.features!.shiftRatio).toBe(distributed.features!.shiftRatio);
    expect(clustered.features!.symbolRatio).toBe(distributed.features!.symbolRatio);
    expect(clustered.features!.burstConcentration).toBeGreaterThan(
      distributed.features!.burstConcentration,
    );
  });

  it('rates mixed EN/RU text and counts layout changes separately from Shift requirements', () => {
    expect(assessText('Hello мир '.repeat(30))).toMatchObject({
      language: 'mixed',
      profile: 'mixed-en-ru',
      status: 'rated',
      reason: null,
    });
    const mixed = assessText('go мы '.repeat(50));
    expect(mixed.features!.shiftRatio).toBe(0);
    expect(mixed.features!.modifierSwitchRatio).toBeCloseTo(99 / 299);
    // Commas use the following word's layout; a trailing comma uses the preceding word.
    expect(assessCatalogText('go, мы,go,').features!.shiftRatio).toBeCloseTo(1 / 10);
    expect(assessCatalogText('go, мы,').features!.shiftRatio).toBeCloseTo(2 / 7);
  });

  it('does not invent a load estimate for unsupported characters or unknown scripts', () => {
    expect(assessText('中文'.repeat(150))).toMatchObject({
      language: 'unknown',
      status: 'unsupported',
      reason: 'unsupported-characters',
      unsupportedCharacters: ['中', '文'],
    });
    expect(assessText('ab —\u00a0'.repeat(60))).toMatchObject({
      status: 'unsupported',
      unsupportedCharacters: ['—', '\u00a0'],
    });
  });

  it('ranks every current catalogue excerpt, including the mixed phrase and short excerpts', () => {
    expect(PRACTICE_TEXTS).toHaveLength(400);
    for (const passage of PRACTICE_TEXTS) {
      expect(assessCatalogText(passage.text, passage.language).status, passage.id).toBe('rated');
    }
    const mixed = PRACTICE_TEXTS.find(({ id }) => id === 'ru-030')!;
    expect(assessCatalogText(mixed.text)).toMatchObject({
      language: 'mixed',
      profile: 'mixed-en-ru',
      status: 'rated',
    });
  });

  it.each([
    [' '.repeat(300), 'no-letters'],
    ['12!?'.repeat(75), 'no-letters'],
    ['aA '.repeat(100), 'repetitive-content'],
  ])('does not rate blank, symbol-only or single-letter exercises', (text, reason) => {
    expect(assessText(text)).toMatchObject({
      status: 'unsupported',
      reason,
      difficulty: null,
      difficultyBand: null,
    });
  });

  it('counts whitespace without trimming or normalizing the supplied string', () => {
    const text = ' ab\t\r\n'.repeat(60);
    expect(text.length).toBe(360);
    const result = assessText(text);
    expect(result.characterCount).toBe(300); // CRLF is one grapheme and one Enter stroke.
    expect(result.status).toBe('rated');
    expect(result.features!.symbolRatio).toBe(0);
  });

  it('models an expected tab with the accepted Space key, without charging a pinky transition', () => {
    expect(assessText('a\tb '.repeat(75))).toEqual(assessText('a b '.repeat(75)));
  });

  it.each([
    ['es', 'El niño preguntó: ¿qué día es hoy? ¡Qué alegría! ', 'es-qwerty'],
    ['pt', 'A bênção da avó, o café e o pão de açúcar. ', 'pt-br-abnt2'],
    ['pt-PT', 'À janela, o avô lê: «Que manhã tão agradável!» ', 'pt-pt-qwerty'],
    ['it', 'La città è bella; perché non c’è più il sole? ', 'it-qwerty'],
    ['de', 'Grüße aus Köln: schöne Äpfel und süßes Öl. ', 'de-qwertz'],
    ['fr', 'Le cœur de Noël, la forêt et les fenêtres. ', 'fr-azerty'],
  ] as const)(
    'rates %s with its own keyboard and equivalent Unicode forms',
    (language, text, profile) => {
      const passage = text.replaceAll('’', "'").repeat(10);
      const result = assessText(passage, language);
      expect(result).toMatchObject({
        status: 'rated',
        language,
        profile,
        unsupportedCharacters: [],
      });
      expect(assessText(passage.normalize('NFD'), language)).toEqual(result);
    },
  );

  it('uses the requested Latin layout instead of guessing from shared letters', () => {
    const text = 'a simple phrase, avec des mots. '.repeat(15);
    expect(assessText(text, 'fr').profile).toBe('fr-azerty');
    expect(assessText(text, 'de').profile).toBe('de-qwertz');
    expect(assessText(text, 'fr').features).not.toEqual(assessText(text, 'en').features);
  });

  it('is deterministic, bounded and independent of assessment order or a growing catalogue', () => {
    const before = assessText(prose.repeat(4));
    const difficult = assessText('Well, "I?!" she said: [42] {YES}; (Q?Z!) > 7. '.repeat(10));
    const after = assessText(prose.repeat(4));
    expect(before).toEqual(after);
    expect(before.difficulty!).toBeGreaterThanOrEqual(0);
    expect(difficult.difficulty!).toBeLessThanOrEqual(100);
    expect(difficult.difficulty!).toBeGreaterThan(before.difficulty!);
    expect(Number.isFinite(difficult.difficulty)).toBe(true);
  });
});

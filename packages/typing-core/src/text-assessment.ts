import { segmentText } from './text.js';
import type { Language } from './languages.js';
import { keySequenceForCharacter } from './keyboard-layout.js';

export const MIN_ASSESSMENT_LENGTH = 300;
export const TEXT_ASSESSMENT_VERSION = 'keyboard-v2';

export type TextLengthBand = 'short' | 'medium' | 'long' | 'extended';
export type TextDifficultyBand = 'easy' | 'moderate' | 'hard' | 'expert' | 'extreme';
export type TextAssessmentLanguage = Language | 'mixed' | 'unknown';
export type TextAssessmentProfile =
  | 'en-us-qwerty'
  | 'ru-pc-jcuken'
  | 'es-qwerty'
  | 'pt-br-abnt2'
  | 'pt-pt-qwerty'
  | 'it-qwerty'
  | 'de-qwertz'
  | 'fr-azerty'
  | 'mixed-en-ru'
  | 'mixed-latin-ru';

const PROFILES: Record<Language, TextAssessmentProfile> = {
  en: 'en-us-qwerty',
  ru: 'ru-pc-jcuken',
  es: 'es-qwerty',
  pt: 'pt-br-abnt2',
  'pt-PT': 'pt-pt-qwerty',
  it: 'it-qwerty',
  de: 'de-qwertz',
  fr: 'fr-azerty',
};
export type TextAssessmentReason =
  'too-short' | 'no-letters' | 'repetitive-content' | 'unsupported-characters';

export interface TextAssessmentFeatures {
  readonly shiftRatio: number;
  readonly modifierSwitchRatio: number;
  readonly symbolRatio: number;
  readonly sameFingerRatio: number;
  readonly burstConcentration: number;
}

export interface TextAssessment {
  readonly version: string;
  readonly characterCount: number;
  readonly lengthBand: TextLengthBand;
  readonly language: TextAssessmentLanguage;
  readonly profile: TextAssessmentProfile | null;
  readonly status: 'rated' | 'too-short' | 'unsupported';
  readonly reason: TextAssessmentReason | null;
  readonly difficulty: number | null;
  readonly difficultyBand: TextDifficultyBand | null;
  readonly unsupportedCharacters: readonly string[];
  readonly features: TextAssessmentFeatures | null;
}

type Finger = 'lp' | 'lr' | 'lm' | 'li' | 'ri' | 'rm' | 'rr' | 'rp' | 'thumb';
type Modifier = 'none' | 'left-shift' | 'right-shift' | 'alt' | 'alt-shift';
type Layout = Language;

interface KeyStroke {
  readonly key: string;
  readonly finger: Finger;
  readonly modifier: Modifier;
}

// Plain keyboard data deliberately stays independent of the rendered keyboard and Angular.
// Profiles match the existing ANSI guidance: US QWERTY and Russian PC ЙЦУКЕН.
function createKeyboard(language: 'en' | 'ru'): ReadonlyMap<string, KeyStroke> {
  const keys = new Map<string, KeyStroke>();
  const add = (key: string, finger: Finger, normal: string, shifted: string) => {
    keys.set(normal, { key, finger, modifier: 'none' });
    if (shifted) {
      keys.set(shifted, {
        key,
        finger,
        modifier: finger.startsWith('l') ? 'right-shift' : 'left-shift',
      });
    }
  };
  const numberFingers: readonly Finger[] = [
    'lp',
    'lr',
    'lm',
    'li',
    'li',
    'ri',
    'ri',
    'rm',
    'rr',
    'rp',
  ];
  const numberShift = language === 'en' ? '!@#$%^&*()' : '!"№;%:?*()';
  [...'1234567890'].forEach((digit, index) =>
    add(`Digit${digit}`, numberFingers[index], digit, numberShift[index]),
  );
  const letterRows: readonly [string, string, readonly Finger[]][] = [
    ['qwertyuiop', 'йцукенгшщз', ['lp', 'lr', 'lm', 'li', 'li', 'ri', 'ri', 'rm', 'rr', 'rp']],
    ['asdfghjkl', 'фывапролд', ['lp', 'lr', 'lm', 'li', 'li', 'ri', 'ri', 'rm', 'rr']],
    ['zxcvbnm', 'ячсмить', ['lp', 'lr', 'lm', 'li', 'li', 'ri', 'ri']],
  ];
  for (const [english, russian, fingers] of letterRows) {
    [...english].forEach((letter, index) => {
      const normal = language === 'en' ? letter : russian[index];
      add(`Key${letter.toUpperCase()}`, fingers[index], normal, normal.toUpperCase());
    });
  }
  const punctuation: readonly [string, Finger, string, string, string, string][] = [
    ['Backquote', 'lp', '`', '~', 'ё', 'Ё'],
    ['Minus', 'rp', '-', '_', '-', '_'],
    ['Equal', 'rp', '=', '+', '=', '+'],
    ['BracketLeft', 'rp', '[', '{', 'х', 'Х'],
    ['BracketRight', 'rp', ']', '}', 'ъ', 'Ъ'],
    ['Backslash', 'rp', '\\', '|', '\\', '/'],
    ['Semicolon', 'rp', ';', ':', 'ж', 'Ж'],
    ['Quote', 'rp', "'", '"', 'э', 'Э'],
    ['Comma', 'rm', ',', '<', 'б', 'Б'],
    ['Period', 'rr', '.', '>', 'ю', 'Ю'],
    ['Slash', 'rp', '/', '?', '.', ','],
  ];
  for (const [key, finger, en, enShift, ru, ruShift] of punctuation) {
    add(key, finger, language === 'en' ? en : ru, language === 'en' ? enShift : ruShift);
  }
  add('Space', 'thumb', ' ', '');
  // The trainer enters an expected tab with Space; Tab remains focus navigation.
  add('Space', 'thumb', '\t', '');
  for (const newline of ['\n', '\r', '\r\n']) add('Enter', 'rp', newline, '');
  return keys;
}

const KEYBOARDS = { en: createKeyboard('en'), ru: createKeyboard('ru') };
const FINGERS_BY_CODE = new Map([...KEYBOARDS.en.values()].map(({ key, finger }) => [key, finger]));
FINGERS_BY_CODE.set('IntlBackslash', 'lp');
FINGERS_BY_CODE.set('IntlRo', 'rp');

function keyStrokes(character: string, language: Layout): readonly KeyStroke[] {
  if (language === 'en' || language === 'ru') {
    const key = KEYBOARDS[language].get(character);
    return key ? [key] : [];
  }
  // Ratings use a stable Windows profile, independently of the user's display platform.
  return keySequenceForCharacter(character, language, 'windows').map((stroke) => {
    const finger = FINGERS_BY_CODE.get(stroke.code) ?? 'rp';
    return {
      key: stroke.code,
      finger,
      modifier: stroke.alt
        ? stroke.shift
          ? 'alt-shift'
          : 'alt'
        : stroke.shift
          ? finger.startsWith('l')
            ? 'right-shift'
            : 'left-shift'
          : 'none',
    };
  });
}

// Fixed product anchors, not percentiles estimated from today's small catalogue.
// Changing the keys, rules, weights or anchors requires a new assessment version.
const FEATURE_ANCHORS: TextAssessmentFeatures = {
  shiftRatio: 0.15,
  modifierSwitchRatio: 0.25,
  symbolRatio: 0.2,
  sameFingerRatio: 0.18,
  burstConcentration: 0.6,
};
const FEATURE_WEIGHTS: TextAssessmentFeatures = {
  shiftRatio: 0.3,
  modifierSwitchRatio: 0.15,
  symbolRatio: 0.15,
  sameFingerRatio: 0.15,
  burstConcentration: 0.1,
};
const TOTAL_WEIGHT = 0.85; // No word-frequency corpus: omit lexical rarity and renormalize.

function lengthBand(length: number): TextLengthBand {
  if (length < 500) return 'short';
  if (length < 800) return 'medium';
  if (length < 1_200) return 'long';
  return 'extended';
}

function difficultyBand(difficulty: number): TextDifficultyBand {
  if (difficulty < 20) return 'easy';
  if (difficulty < 40) return 'moderate';
  if (difficulty < 60) return 'hard';
  if (difficulty < 80) return 'expert';
  return 'extreme';
}

function languageOf(characters: readonly string[], preferred: Language): TextAssessmentLanguage {
  const latin = characters.some((character) => /\p{Script=Latin}/u.test(character));
  const cyrillic = characters.some((character) => /\p{Script=Cyrillic}/u.test(character));
  return latin && cyrillic
    ? 'mixed'
    : latin
      ? preferred === 'ru'
        ? 'en'
        : preferred
      : cyrillic
        ? 'ru'
        : 'unknown';
}

function acceptedKeyCharacter(character: string): string {
  const normalized = character.normalize('NFC');
  // The session accepts е for ё (and Е for Ё); do not charge for an optional reach.
  return normalized === 'ё' ? 'е' : normalized === 'Ё' ? 'Е' : normalized;
}

function characterLanguage(character: string, preferred: Language): Layout | null {
  if (/\p{Script=Latin}/u.test(character)) return preferred === 'ru' ? 'en' : preferred;
  if (/\p{Script=Cyrillic}/u.test(character)) return 'ru';
  return null;
}

function characterLayouts(characters: readonly string[], preferred: Language): Layout[] {
  const languages = characters.map((character) => characterLanguage(character, preferred));
  // Like the session guidance, punctuation follows the next letter's language.
  // At the end of the text, retain the last language instead. Unknown scripts
  // will be rejected by keyboard coverage, never silently counted as easy keys.
  let next: Layout = preferred;
  for (const language of languages) if (language) next = language;
  const layouts: Layout[] = new Array(characters.length);
  for (let index = characters.length - 1; index >= 0; index--) {
    next = languages[index] ?? next;
    layouts[index] = next;
  }
  return layouts;
}

function burstConcentration(loads: readonly number[]): number {
  const windowSize = Math.min(20, loads.length);
  if (windowSize === 0) return 0;
  const windows: number[] = [];
  let sum = loads.slice(0, windowSize).reduce((total, value) => total + value, 0);
  windows.push(sum / windowSize);
  for (let index = windowSize; index < loads.length; index++) {
    sum += loads[index] - loads[index - windowSize];
    windows.push(sum / windowSize);
  }
  const mean = windows.reduce((total, value) => total + value, 0) / windows.length;
  const topCount = Math.max(1, Math.ceil(windows.length * 0.1));
  const topMean =
    windows
      .sort((first, second) => second - first)
      .slice(0, topCount)
      .reduce((total, value) => total + value, 0) / topCount;
  return Math.max(0, topMean - mean);
}

function measureFeatures(
  characters: readonly string[],
  layouts: readonly Layout[],
): TextAssessmentFeatures {
  let shift = 0;
  let switches = 0;
  let symbols = 0;
  let sameFinger = 0;
  let previousModifier: Modifier = 'none';
  let previousLayout: Layout | undefined;
  let previousKey: KeyStroke | undefined;
  const loads: number[] = [];
  let strokeCount = 0;
  characters.forEach((character, index) => {
    const whitespace = /^\s+$/u.test(character);
    const symbol = !whitespace && !/^\p{L}$/u.test(character);
    symbols += Number(symbol);
    let load = Number(symbol);
    for (const key of keyStrokes(character, layouts[index])) {
      const shifted = key.modifier.includes('shift');
      const modifier = whitespace ? previousModifier : key.modifier;
      const layout = whitespace ? (previousLayout ?? layouts[index]) : layouts[index];
      const switched =
        strokeCount > 0 && (modifier !== previousModifier || layout !== previousLayout);
      shift += Number(shifted);
      switches += Number(switched);
      sameFinger += Number(
        previousKey !== undefined &&
          previousKey.finger === key.finger &&
          previousKey.key !== key.key,
      );
      load += Number(key.modifier !== 'none') + Number(switched);
      previousModifier = modifier;
      previousLayout = layout;
      previousKey = key;
      strokeCount++;
    }
    loads.push(load);
  });
  const pairs = Math.max(1, strokeCount - 1);
  return {
    shiftRatio: shift / strokeCount,
    modifierSwitchRatio: switches / pairs,
    symbolRatio: symbols / characters.length,
    sameFingerRatio: sameFinger / pairs,
    burstConcentration: burstConcentration(loads),
  };
}

/** A versioned keyboard-load heuristic; it does not modify text or predict reading difficulty. */
export function assessText(text: string, language: Language = 'en'): TextAssessment {
  return assess(text, MIN_ASSESSMENT_LENGTH, language);
}

/** Trusted catalogue excerpts can be ranked even if shorter than the custom-input minimum. */
export function assessCatalogText(text: string, language: Language = 'en'): TextAssessment {
  return assess(text, 0, language);
}

function assess(text: string, minimumLength: number, preferred: Language): TextAssessment {
  const originalCharacters = segmentText(text);
  const characters = originalCharacters.map(acceptedKeyCharacter);
  const characterCount = characters.length;
  const language = languageOf(characters, preferred);
  const layouts = characterLayouts(characters, preferred);
  const unsupportedCharacters = [
    ...new Set(
      originalCharacters.filter((_, index) => {
        const character = characters[index];
        return keyStrokes(character, layouts[index]).length === 0;
      }),
    ),
  ];
  const distinctLetters = new Set(
    characters
      .filter((character) => /\p{L}/u.test(character))
      .map((character) => character.toLowerCase()),
  );
  const reason: TextAssessmentReason | null =
    characterCount < minimumLength
      ? 'too-short'
      : distinctLetters.size === 0
        ? 'no-letters'
        : language === 'unknown' || unsupportedCharacters.length > 0
          ? 'unsupported-characters'
          : distinctLetters.size === 1
            ? 'repetitive-content'
            : null;
  const metadata = {
    version: TEXT_ASSESSMENT_VERSION,
    characterCount,
    lengthBand: lengthBand(characterCount),
    language,
    profile:
      language === 'unknown'
        ? null
        : language === 'mixed'
          ? preferred === 'en' || preferred === 'ru'
            ? 'mixed-en-ru'
            : 'mixed-latin-ru'
          : PROFILES[language],
    unsupportedCharacters,
  } as const;
  if (reason) {
    return {
      ...metadata,
      status: reason === 'too-short' ? 'too-short' : 'unsupported',
      reason,
      difficulty: null,
      difficultyBand: null,
      features: null,
    };
  }
  const features = measureFeatures(characters, layouts);
  const weighted = (Object.keys(FEATURE_WEIGHTS) as (keyof TextAssessmentFeatures)[]).reduce(
    (sum, feature) =>
      sum + FEATURE_WEIGHTS[feature] * Math.min(1, features[feature] / FEATURE_ANCHORS[feature]),
    0,
  );
  const difficulty = Math.min(100, Math.round((weighted / TOTAL_WEIGHT) * 1_000) / 10);
  return {
    ...metadata,
    status: 'rated',
    reason: null,
    difficulty,
    difficultyBand: difficultyBand(difficulty),
    features,
  };
}

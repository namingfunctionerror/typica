import { describe, expect, it } from 'vitest';
import { characterForCode, keySequenceForCharacter, mainKeysForPlatform } from './keyboard-layout';
import { LANGUAGES } from '../../i18n/languages';
import type { KeyboardPlatform } from '../../state/keyboard-platform';

const languages = LANGUAGES.map(({ code }) => code);
const platforms: readonly KeyboardPlatform[] = ['mac', 'windows'];

describe('localized keyboard character maps', () => {
  it.each([
    ['es', 'mac', 'Semicolon', false, false, 'ñ'],
    ['es', 'windows', 'Equal', true, false, '¿'],
    ['pt', 'mac', 'Semicolon', true, false, 'Ç'],
    ['pt', 'windows', 'IntlRo', false, false, '/'],
    ['pt', 'windows', 'IntlBackslash', true, false, '|'],
    ['pt-PT', 'windows', 'Equal', false, false, '«'],
    ['pt-PT', 'windows', 'Equal', true, false, '»'],
    ['pt-PT', 'windows', 'Quote', false, false, 'º'],
    ['pt-PT', 'mac', 'Equal', false, false, '+'],
    ['pt-PT', 'mac', 'BracketLeft', false, false, 'º'],
    ['pt-PT', 'mac', 'Backslash', true, false, '|'],
    ['pt-PT', 'mac', 'Backquote', false, false, '§'],
    ['pt-PT', 'mac', 'IntlBackslash', false, false, '<'],
    ['pt-PT', 'windows', 'Backquote', false, false, '\\'],
    ['pt-PT', 'windows', 'Digit5', false, true, '€'],
    ['pt-PT', 'mac', 'Digit3', false, true, '€'],
    ['pt-PT', 'windows', 'Digit2', false, true, '@'],
    ['pt-PT', 'mac', 'Digit2', false, true, '@'],
    ['it', 'mac', 'BracketLeft', true, false, 'é'],
    ['it', 'windows', 'BracketLeft', false, false, 'è'],
    ['de', 'mac', 'KeyY', false, false, 'z'],
    ['de', 'windows', 'KeyZ', true, false, 'Y'],
    ['de', 'windows', 'Minus', true, true, 'ẞ'],
    ['de', 'mac', 'BracketLeft', true, false, 'Ü'],
    ['de', 'windows', 'Quote', false, false, 'ä'],
    ['fr', 'mac', 'KeyQ', false, false, 'a'],
    ['fr', 'windows', 'KeyA', false, false, 'q'],
    ['fr', 'windows', 'Semicolon', false, false, 'm'],
    ['fr', 'windows', 'Digit2', false, false, 'é'],
    ['fr', 'windows', 'Digit2', true, false, '2'],
    ['fr', 'mac', 'Digit6', false, false, '§'],
    ['fr', 'windows', 'Digit6', false, false, '-'],
    ['fr', 'mac', 'KeyO', false, true, 'œ'],
  ] as const)(
    '%s %s physical %s outputs the verified modifier state',
    (language, platform, code, shift, alt, expected) => {
      expect(characterForCode(code, language, platform, shift, alt)).toBe(expected);
    },
  );

  it.each(platforms)('keeps ISO and ABNT2 keycaps separate on %s', (platform) => {
    for (const language of languages) {
      const keys = mainKeysForPlatform(platform, language);
      expect(new Set(keys.map((key) => key.code)).size).toBe(keys.length);
      for (const key of keys) {
        expect(key.x).toBeGreaterThanOrEqual(0);
        expect(key.x + key.width).toBeLessThanOrEqual(810);
        for (const other of keys.filter((other) => other.code !== key.code)) {
          const overlaps =
            key.x < other.x + other.width &&
            key.x + key.width > other.x &&
            key.y < other.y + other.height &&
            key.y + key.height > other.y;
          expect(overlaps, `${language}: ${key.code} overlaps ${other.code}`).toBe(false);
        }
      }
      expect(keys.some((key) => key.code === 'IntlBackslash')).toBe(
        !['en', 'ru'].includes(language),
      );
      expect(keys.some((key) => key.code === 'IntlRo')).toBe(language === 'pt');
    }
  });

  it.each(platforms)(
    'composes Spanish and Portuguese accents using real dead keys on %s',
    (platform) => {
      expect(characterForCode('Quote', 'es', platform)).toBe('Dead');
      expect(keySequenceForCharacter('á', 'es', platform)).toEqual([
        { code: 'Quote', shift: false, alt: false, dead: '\u0301' },
        { code: 'KeyA', shift: false, alt: false },
      ]);
      expect(keySequenceForCharacter('A\u0301', 'es', platform)).toEqual([
        { code: 'Quote', shift: false, alt: false, dead: '\u0301' },
        { code: 'KeyA', shift: true, alt: false },
      ]);
      expect(keySequenceForCharacter('ã', 'pt', platform)).toEqual([
        { code: 'Quote', shift: false, alt: false, dead: '\u0303' },
        { code: 'KeyA', shift: false, alt: false },
      ]);
    },
  );

  it.each(platforms)('keeps Portugal accent sequences distinct from Brazil on %s', (platform) => {
    const tildeCode = platform === 'mac' ? 'Quote' : 'Backslash';
    expect(keySequenceForCharacter('ã', 'pt-PT', platform)).toEqual([
      { code: tildeCode, shift: false, alt: false, dead: '\u0303' },
      { code: 'KeyA', shift: false, alt: false },
    ]);
    expect(keySequenceForCharacter('á', 'pt-PT', platform)).toEqual([
      { code: 'BracketRight', shift: false, alt: false, dead: '\u0301' },
      { code: 'KeyA', shift: false, alt: false },
    ]);
    expect(keySequenceForCharacter('á', 'pt', platform)[0].code).toBe('BracketLeft');
    expect(keySequenceForCharacter('A\u0300', 'pt-PT', platform)).toEqual([
      { code: 'BracketRight', shift: true, alt: false, dead: '\u0300' },
      { code: 'KeyA', shift: true, alt: false },
    ]);
    expect(keySequenceForCharacter('Ê', 'pt-PT', platform)).toEqual([
      { code: tildeCode, shift: true, alt: false, dead: '\u0302' },
      { code: 'KeyE', shift: true, alt: false },
    ]);
    expect(keySequenceForCharacter('ü', 'pt-PT', platform)).toEqual([
      {
        code: platform === 'mac' ? 'BracketRight' : 'BracketLeft',
        shift: false,
        alt: true,
        dead: '\u0308',
      },
      { code: 'KeyU', shift: false, alt: false },
    ]);
    for (const character of 'çÇáàâãéêíóôõúÁÀÂÃÉÊÍÓÔÕÚ') {
      expect(keySequenceForCharacter(character, 'pt-PT', platform), character).not.toHaveLength(0);
    }
  });

  it('does not invent uppercase accents on legacy Windows layouts', () => {
    expect(characterForCode('BracketLeft', 'it', 'windows', true)).toBe('é');
    expect(keySequenceForCharacter('È', 'it', 'windows')).toEqual(
      [...'0200'].map((digit) => ({
        code: `Numpad${digit}`,
        shift: false,
        alt: true,
        altKey: 'AltLeft',
      })),
    );
    expect(keySequenceForCharacter('œ', 'fr', 'windows')).toEqual(
      [...'0156'].map((digit) => ({
        code: `Numpad${digit}`,
        shift: false,
        alt: true,
        altKey: 'AltLeft',
      })),
    );
  });

  it('uses direct letters before alternate or composed routes and never uppercase ß as SS', () => {
    expect(keySequenceForCharacter('ü', 'de', 'mac')).toEqual([
      { code: 'BracketLeft', shift: false, alt: false },
    ]);
    expect(keySequenceForCharacter('ß', 'de', 'windows')).toEqual([
      { code: 'Minus', shift: false, alt: false },
    ]);
    expect(keySequenceForCharacter('SS', 'de', 'windows')).toEqual([]);
  });

  it('retains English/Russian limits and supports whitespace', () => {
    expect(keySequenceForCharacter('ё', 'en', 'mac')).toEqual([]);
    expect(keySequenceForCharacter('a', 'ru', 'windows')).toEqual([]);
    expect(keySequenceForCharacter('🙂', 'es', 'windows')).toEqual([]);
    expect(keySequenceForCharacter('\n', 'fr', 'mac')[0].code).toBe('Enter');
    expect(keySequenceForCharacter('\t', 'pt', 'windows')[0].code).toBe('Space');
  });
});

describe('explicit English keyboard variants', () => {
  it.each(platforms)('maps standard Dvorak printable positions and Shift on %s', (platform) => {
    expect(characterForCode('KeyQ', 'en', platform, false, false, 'dvorak')).toBe("'");
    expect(characterForCode('KeyQ', 'en', platform, true, false, 'dvorak')).toBe('"');
    expect(characterForCode('Minus', 'en', platform, true, false, 'dvorak')).toBe('{');
    expect(characterForCode('KeyS', 'en', platform, false, false, 'dvorak')).toBe('o');
    expect(keySequenceForCharacter('E', 'en', platform, 'dvorak')).toEqual([
      { code: 'KeyD', shift: true, alt: false },
    ]);
  });

  it.each(platforms)(
    'maps Colemak letters and its semicolon without moving key geometry on %s',
    (platform) => {
      expect(characterForCode('KeyE', 'en', platform, false, false, 'colemak')).toBe('f');
      expect(characterForCode('KeyP', 'en', platform, true, false, 'colemak')).toBe(':');
      expect(characterForCode('Semicolon', 'en', platform, false, false, 'colemak')).toBe('o');
      expect(keySequenceForCharacter('e', 'en', platform, 'colemak')[0].code).toBe('KeyK');
      for (const variant of ['dvorak', 'colemak'] as const) {
        const keys = mainKeysForPlatform(platform, 'en', variant);
        const geometry = (key: (typeof keys)[number]) => [
          key.code,
          key.x,
          key.y,
          key.width,
          key.height,
        ];
        expect(keys.map(geometry)).toEqual(mainKeysForPlatform(platform, 'en').map(geometry));
        for (const value of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()[]{};:\'",.<>/?') {
          const sequence = keySequenceForCharacter(value, 'en', platform, variant);
          expect(sequence).toHaveLength(1);
          const stroke = sequence[0];
          expect(
            characterForCode(stroke.code, 'en', platform, stroke.shift, stroke.alt, variant),
          ).toBe(value);
        }
      }
    },
  );

  it('preserves the native map when an English variant is incompatible with the language', () => {
    expect(mainKeysForPlatform('windows', 'fr', 'dvorak')).toEqual(
      mainKeysForPlatform('windows', 'fr'),
    );
    expect(characterForCode('KeyQ', 'fr', 'windows', false, false, 'azerty')).toBe('a');
    expect(characterForCode('KeyY', 'de', 'windows', false, false, 'qwertz')).toBe('z');
  });
});

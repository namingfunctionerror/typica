import type { KeyboardPlatform } from './keyboard-platform.js';
import { LANGUAGES, type Language } from './languages.js';
import { characterLayers, type CharacterLayer } from './keyboard-character-maps.js';

export type KeyboardLayout = 'qwerty' | 'azerty' | 'qwertz' | 'jcuken' | 'dvorak' | 'colemak';
export type KeyboardLayoutPreference = 'auto' | KeyboardLayout;

export const KEYBOARD_LAYOUT_NAMES: Readonly<Record<KeyboardLayout, string>> = {
  qwerty: 'QWERTY',
  azerty: 'AZERTY',
  qwertz: 'QWERTZ',
  jcuken: 'ЙЦУКЕН',
  dvorak: 'Dvorak',
  colemak: 'Colemak',
};

export function isKeyboardLayoutPreference(value: unknown): value is KeyboardLayoutPreference {
  return (
    value === 'auto' || (typeof value === 'string' && Object.hasOwn(KEYBOARD_LAYOUT_NAMES, value))
  );
}

export function keyboardLayoutsForLanguage(language: Language): readonly KeyboardLayout[] {
  if (language === 'en') return ['qwerty', 'dvorak', 'colemak'];
  if (language === 'fr') return ['azerty'];
  if (language === 'de') return ['qwertz'];
  if (language === 'ru') return ['jcuken'];
  return ['qwerty'];
}

export function resolveKeyboardLayout(
  language: Language,
  preference: KeyboardLayoutPreference,
): KeyboardLayout {
  const choices = keyboardLayoutsForLanguage(language);
  return preference !== 'auto' && choices.includes(preference) ? preference : choices[0];
}

export type KeyboardIconShape =
  | { type: 'path'; d: string }
  | { type: 'circle'; x: number; y: number; radius: number }
  | { type: 'rect'; x: number; y: number; width: number; height: number; radius: number };

const path = (d: string): KeyboardIconShape => ({ type: 'path', d });
const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): KeyboardIconShape => ({ type: 'rect', x, y, width, height, radius });

export const KEYBOARD_ICONS = {
  tab: [path('M1 6h11M9 3l3 3-3 3M13 2v8')],
  caps: [path('M7 1 1 7h3v4h6V7h3L7 1ZM4 14h6')],
  shift: [path('M7 1 1 7h3v6h6V7h3L7 1Z')],
  enter: [path('M13 2v6H2m4-4L2 8l4 4')],
  delete: [path('M5 2h10v10H5L0 7l5-5Zm3 3 4 4m0-4L8 9')],
  option: [path('M1 2h3l7 11h4M9 2h6')],
  control: [path('m2 9 5-5 5 5')],
  windows: [rect(1, 1, 5, 5, 0), rect(8, 1, 5, 5, 0), rect(1, 8, 5, 5, 0), rect(8, 8, 5, 5, 0)],
  power: [path('M7 0v6M3 2.5a6 6 0 1 0 8 0')],
  sun: [
    { type: 'circle', x: 7, y: 7, radius: 3 } as KeyboardIconShape,
    path('M7 0v1M7 13v1M0 7h1m12 0h1M2 2l.8.8m8.4 8.4.8.8M12 2l-.8.8m-8.4 8.4L2 12'),
  ],
  mission: [rect(0.5, 1, 13, 11, 1.4), path('M5 1v11m0-5h8')],
  launchpad: [
    rect(1, 1, 4, 4, 0.6),
    rect(9, 1, 4, 4, 0.6),
    rect(1, 9, 4, 4, 0.6),
    rect(9, 9, 4, 4, 0.6),
  ],
  backlight: [path('M0 10h14M2 13h10M7 2v2M1 5l1.4 1.4M13 5l-1.4 1.4M4 8a3 3 0 0 1 6 0')],
  previous: [path('m7 2-6 5 6 5V2Zm6 0L7 7l6 5V2Z')],
  play: [path('m1 2 7 5-7 5V2ZM11 2v10m3-10v10')],
  next: [path('m1 2 6 5-6 5V2Zm6 0 6 5-6 5V2Z')],
  mute: [path('M1 5h3l4-3v10l-4-3H1V5Zm10 0 4 4m0-4-4 4')],
  volume: [path('M0 5h3l4-3v10L3 9H0V5Zm10-1a5 5 0 0 1 0 6')],
  loud: [path('M0 5h3l4-3v10L3 9H0V5Zm10-1a5 5 0 0 1 0 6m2-8a8 8 0 0 1 0 10')],
  left: [path('m2 0-4 3 4 3')],
  right: [path('m-2 0 4 3-4 3')],
  up: [path('m-3 4 3-4 3 4')],
  down: [path('m-3 0 3 4 3-4')],
} satisfies Record<string, readonly KeyboardIconShape[]>;

export interface KeyboardKey {
  code: string;
  label: string;
  shifted?: string;
  alternate?: string;
  alternateShifted?: string;
  /** Explicit output states, including dead-key metadata. */
  layers?: readonly CharacterLayer[];
  ru?: string;
  ruShifted?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind?: 'modifier' | 'function' | 'arrow';
  icon?: keyof typeof KEYBOARD_ICONS;
  iconScale?: number;
}

type RowEntry = [
  code: string,
  label: string,
  units?: number,
  shifted?: string,
  ru?: string,
  ruShifted?: string,
];

const MODIFIER_ICONS: Readonly<Record<string, keyof typeof KEYBOARD_ICONS>> = {
  Backspace: 'delete',
  Tab: 'tab',
  CapsLock: 'caps',
  Enter: 'enter',
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
  ControlLeft: 'control',
  AltLeft: 'option',
  AltRight: 'option',
};

function row(y: number, entries: readonly RowEntry[]): KeyboardKey[] {
  let x = 18;
  return entries.map(([code, label, units = 1, shifted = '', ru = label, ruShifted = shifted]) => {
    const key: KeyboardKey = {
      code,
      label,
      shifted,
      ru,
      ruShifted,
      x,
      y,
      width: units * 52 - 6,
      height: 46,
      kind:
        MODIFIER_ICONS[code] ||
        code.startsWith('Meta') ||
        code === 'Fn' ||
        code === 'ControlRight' ||
        code === 'ContextMenu'
          ? 'modifier'
          : undefined,
      icon: MODIFIER_ICONS[code],
    };
    x += units * 52;
    return key;
  });
}

function letters(english: string, russian: string): RowEntry[] {
  return [...english].map((letter, index) => [`Key${letter}`, letter, 1, '', russian[index]]);
}

const FUNCTION_ICONS: (keyof typeof KEYBOARD_ICONS)[] = [
  'sun',
  'sun',
  'mission',
  'launchpad',
  'backlight',
  'backlight',
  'previous',
  'play',
  'next',
  'mute',
  'volume',
  'loud',
];
const FUNCTION_WIDTH = (774 - 13 * 6) / 14;
const FUNCTION_KEYS: KeyboardKey[] = Array.from({ length: 14 }, (_, index) => ({
  code: index === 0 ? 'Escape' : index === 13 ? 'Power' : `F${index}`,
  label: index === 0 ? 'esc' : index === 13 ? '' : `F${index}`,
  x: 18 + index * (FUNCTION_WIDTH + 6),
  y: 18,
  width: FUNCTION_WIDTH,
  height: 24,
  kind: 'function',
  icon: index === 0 ? undefined : index === 13 ? 'power' : FUNCTION_ICONS[index - 1],
  iconScale:
    index === 13 ? 0.72 : [1, 5].includes(index) ? 0.51 : [2, 6].includes(index) ? 0.73 : 0.64,
}));

const ARROW_WIDTH = (137 - 12) / 3;
const ARROW_KEYS: KeyboardKey[] = [
  { code: 'ArrowLeft', x: 655, y: 286, icon: 'left' },
  { code: 'ArrowUp', x: 655 + ARROW_WIDTH + 6, y: 260, icon: 'up' },
  { code: 'ArrowDown', x: 655 + ARROW_WIDTH + 6, y: 286, icon: 'down' },
  { code: 'ArrowRight', x: 655 + 2 * (ARROW_WIDTH + 6), y: 286, icon: 'right' },
].map(
  (key) => ({ ...key, label: '', width: ARROW_WIDTH, height: 20, kind: 'arrow' }) as KeyboardKey,
);

// Canonical Russian PC / US ANSI map retained for existing consumers.
// Rendering uses the platform-specific definitions below; never infer a platform from language.
export const MAIN_KEYS: readonly KeyboardKey[] = [
  ...FUNCTION_KEYS,
  ...row(48, [
    ['Backquote', '`', 1, '~', 'Ё', ''],
    ...[...'1234567890'].map((digit, index): RowEntry => [
      `Digit${digit}`,
      digit,
      1,
      '!@#$%^&*()'[index],
      digit,
      ['!', '"', '№', ';', '%', ':', '?', '*', '(', ')'][index],
    ]),
    ['Minus', '-', 1, '_'],
    ['Equal', '=', 1, '+'],
    ['Backspace', 'delete', 2],
  ]),
  ...row(101, [
    ['Tab', 'tab', 1.5],
    ...letters('QWERTYUIOP', 'ЙЦУКЕНГШЩЗ'),
    ['BracketLeft', '[', 1, '{', 'Х', ''],
    ['BracketRight', ']', 1, '}', 'Ъ', ''],
    ['Backslash', '\\', 1.5, '|', '\\', '/'],
  ]),
  ...row(154, [
    ['CapsLock', 'caps lock', 1.75],
    ...letters('ASDFGHJKL', 'ФЫВАПРОЛД'),
    ['Semicolon', ';', 1, ':', 'Ж', ''],
    ['Quote', "'", 1, '"', 'Э', ''],
    ['Enter', 'return', 2.25],
  ]),
  ...row(207, [
    ['ShiftLeft', 'shift', 2.25],
    ...letters('ZXCVBNM', 'ЯЧСМИТЬ'),
    ['Comma', ',', 1, '<', 'Б', ''],
    ['Period', '.', 1, '>', 'Ю', ''],
    ['Slash', '/', 1, '?', '.', ','],
    ['ShiftRight', 'shift', 2.75],
  ]),
  ...row(260, [
    ['Fn', 'fn'],
    ['ControlLeft', 'control'],
    ['AltLeft', 'option'],
    ['MetaLeft', 'command', 1.25],
    ['Space', '', 5.75],
    ['MetaRight', 'command', 1.25],
    ['AltRight', 'option'],
  ]),
  ...ARROW_KEYS,
];

// Apple's standard Russian input source on ANSI hardware (not Russian – PC).
// Verified against macOS com.apple.keylayout.Russian via UCKeyTranslate.
const MAC_RUSSIAN_LEGENDS: Readonly<Record<string, readonly [string, string]>> = {
  Backquote: [']', '['],
  Digit4: ['4', '%'],
  Digit5: ['5', ':'],
  Digit6: ['6', ','],
  Digit7: ['7', '.'],
  Digit8: ['8', ';'],
  Backslash: ['Ё', ''],
  Slash: ['/', '?'],
};

export const MAC_MAIN_KEYS: readonly KeyboardKey[] = MAIN_KEYS.map((key) => {
  const legends = MAC_RUSSIAN_LEGENDS[key.code];
  return legends ? { ...key, ru: legends[0], ruShifted: legends[1] } : key;
});

export const WINDOWS_MAIN_KEYS: readonly KeyboardKey[] = [
  ...MAIN_KEYS.filter((key) => key.y !== 260 || key.kind === 'arrow').map((key): KeyboardKey => {
    if (key.kind === 'function') {
      return key.code === 'Power'
        ? { ...key, code: 'Delete', label: 'del', icon: undefined }
        : { ...key, icon: undefined };
    }
    if (key.code === 'Backspace') return { ...key, label: 'backspace', ru: 'backspace' };
    if (key.code === 'Enter') return { ...key, label: 'enter', ru: 'enter' };
    return key;
  }),
  ...row(260, [
    ['ControlLeft', 'ctrl', 1.25],
    ['MetaLeft', 'Win'],
    ['AltLeft', 'alt', 1.25],
    ['Space', '', 5.25],
    ['AltRight', 'alt', 1.25],
    ['ContextMenu', 'menu'],
    ['ControlRight', 'ctrl', 1.25],
  ]).map((key): KeyboardKey => ({
    ...key,
    icon: key.code === 'MetaLeft' ? 'windows' : undefined,
  })),
];

/** Resolve physical geometry and legends together; language never selects the platform. */
export function mainKeysForPlatform(
  platform: KeyboardPlatform,
  language: Language = 'en',
  layout: KeyboardLayoutPreference = 'auto',
): readonly KeyboardKey[] {
  const resolved = resolveKeyboardLayout(language, layout);
  if (resolved === 'dvorak' || resolved === 'colemak') return ENGLISH_VARIANTS[platform][resolved];
  return LOCALIZED_MAIN_KEYS[platform][language];
}

function localizedMainKeys(platform: KeyboardPlatform, language: Language): readonly KeyboardKey[] {
  const platformKeys = platform === 'mac' ? MAC_MAIN_KEYS : WINDOWS_MAIN_KEYS;
  if (language === 'en' || language === 'ru') {
    return platformKeys.map((key) => {
      const label = language === 'ru' ? (key.ru ?? key.label) : key.label;
      const shifted = language === 'ru' ? (key.ruShifted ?? key.shifted) : key.shifted;
      const letter = label.toLowerCase() !== label.toUpperCase();
      return {
        ...key,
        label,
        shifted,
        layers: key.kind
          ? undefined
          : [
              { text: letter ? label.toLowerCase() : label },
              { text: letter ? label.toUpperCase() : (shifted ?? '') },
              { text: '' },
              { text: '' },
            ],
      };
    });
  }
  const layers = characterLayers(language, platform);
  const keys: KeyboardKey[] = platformKeys.map((key) => {
    // ISO has a tall Enter, an extra key left of Z, and Backslash on the home row.
    if (key.code === 'Backslash') return { ...key, x: 681, y: 154, width: 46 };
    if (key.code === 'Enter') return { ...key, x: 733, y: 101, width: 59, height: 99 };
    if (key.code === 'ShiftLeft') return { ...key, width: 59 };
    if (key.code === 'ShiftRight' && language === 'pt')
      return { ...key, x: key.x + 52, width: key.width - 52 };
    if (key.code === 'AltRight' && platform === 'windows') return { ...key, label: 'alt gr' };
    return key;
  });
  keys.push({ code: 'IntlBackslash', label: '', x: 83, y: 207, width: 46, height: 46 });
  if (language === 'pt')
    keys.push({ code: 'IntlRo', label: '', x: 655, y: 207, width: 46, height: 46 });
  return keys.map((key) => {
    const states = layers.get(key.code);
    if (!states) return key;
    const [base, shifted, alternate, alternateShifted] = states;
    // Traditional letter caps show one uppercase legend; keep actual output states separate.
    const letterPair = base.text !== shifted.text && base.text.toUpperCase() === shifted.text;
    return {
      ...key,
      layers: states,
      label: letterPair ? shifted.text : base.text,
      shifted: letterPair ? '' : shifted.text,
      alternate: alternate.text,
      alternateShifted: alternateShifted.text,
    };
  });
}

const LOCALIZED_MAIN_KEYS = Object.fromEntries(
  (['mac', 'windows'] as const).map((platform) => [
    platform,
    Object.fromEntries(
      LANGUAGES.map(({ code: language }) => [language, localizedMainKeys(platform, language)]),
    ),
  ]),
) as Record<KeyboardPlatform, Record<Language, readonly KeyboardKey[]>>;

// Standard US Dvorak and Colemak printable positions. Keep physical geometry,
// finger assignments and OS modifier keys; only the characters move.
const VARIANT_ROWS = {
  dvorak: ["',.pyfgcrl/=", 'aoeuidhtns-', ';qjkxbmwvz'],
  colemak: ['qwfpgjluy;[]', "arstdhneio'", 'zxcvbkm,./'],
} as const;
const PRINTABLE_ROWS = [
  [...'QWERTYUIOP'].map((letter) => `Key${letter}`).concat(['BracketLeft', 'BracketRight']),
  [...'ASDFGHJKL'].map((letter) => `Key${letter}`).concat(['Semicolon', 'Quote']),
  [...'ZXCVBNM'].map((letter) => `Key${letter}`).concat(['Comma', 'Period', 'Slash']),
];

function englishVariant(
  platform: KeyboardPlatform,
  layout: 'dvorak' | 'colemak',
): readonly KeyboardKey[] {
  const originals = LOCALIZED_MAIN_KEYS[platform].en;
  const outputs = new Map<string, string>();
  PRINTABLE_ROWS.forEach((codes, row) =>
    codes.forEach((code, index) => outputs.set(code, VARIANT_ROWS[layout][row][index])),
  );
  if (layout === 'dvorak') {
    outputs.set('Minus', '[');
    outputs.set('Equal', ']');
  }
  return originals.map((key) => {
    const text = outputs.get(key.code);
    if (text === undefined) return key;
    const original = originals.find((candidate) => candidate.layers?.[0].text === text)!;
    return { ...key, label: original.label, shifted: original.shifted, layers: original.layers };
  });
}

const ENGLISH_VARIANTS = {
  mac: { dvorak: englishVariant('mac', 'dvorak'), colemak: englishVariant('mac', 'colemak') },
  windows: {
    dvorak: englishVariant('windows', 'dvorak'),
    colemak: englishVariant('windows', 'colemak'),
  },
};

export interface KeyboardStroke {
  code: string;
  shift: boolean;
  /** Option on macOS, AltGr on Windows unless altKey explicitly selects Alt. */
  alt: boolean;
  altKey?: 'AltLeft' | 'AltRight';
  dead?: string;
}

export function characterForCode(
  code: string,
  language: Language,
  platform: KeyboardPlatform,
  shift = false,
  alt = false,
  layout: KeyboardLayoutPreference = 'auto',
): string | null {
  if (code === 'Space') return ' ';
  if (code === 'Enter' || code === 'NumpadEnter') return '\n';
  const key = mainKeysForPlatform(platform, language, layout).find((key) => key.code === code);
  const layer = key?.layers?.[(alt ? 2 : 0) + (shift ? 1 : 0)];
  return layer?.dead ? 'Dead' : layer?.text || null;
}

// CP-1252 Alt codes cover letters absent from legacy French/Italian Windows layouts.
// A leading zero selects the Windows code page rather than the OEM character set.
const WINDOWS_ALT_CODES: Readonly<Record<string, string>> = {
  À: '0192',
  Á: '0193',
  Â: '0194',
  Ã: '0195',
  Ä: '0196',
  Å: '0197',
  Æ: '0198',
  Ç: '0199',
  È: '0200',
  É: '0201',
  Ê: '0202',
  Ë: '0203',
  Ì: '0204',
  Í: '0205',
  Î: '0206',
  Ï: '0207',
  Ð: '0208',
  Ñ: '0209',
  Ò: '0210',
  Ó: '0211',
  Ô: '0212',
  Õ: '0213',
  Ö: '0214',
  Ù: '0217',
  Ú: '0218',
  Û: '0219',
  Ü: '0220',
  Ý: '0221',
  æ: '0230',
  œ: '0156',
  Œ: '0140',
  ÿ: '0255',
  Ÿ: '0159',
};

/** Exact OS keystrokes for one grapheme. Unsupported characters return an empty sequence. */
export function keySequenceForCharacter(
  value: string,
  language: Language,
  platform: KeyboardPlatform,
  layout: KeyboardLayoutPreference = 'auto',
): readonly KeyboardStroke[] {
  const character = value.normalize('NFC');
  if (character === ' ' || character === '\t') return [{ code: 'Space', shift: false, alt: false }];
  if (character === '\n') return [{ code: 'Enter', shift: false, alt: false }];
  if (!character) return [];
  const keys = mainKeysForPlatform(platform, language, layout);
  // Prefer the simplest layer across the whole layout before Option/AltGr alternatives.
  for (let layer = 0; layer < 4; layer++) {
    for (const key of keys) {
      const state = key.layers?.[layer];
      if (state?.text !== character || state.dead) continue;
      return [{ code: key.code, shift: layer % 2 === 1, alt: layer >= 2 }];
    }
  }
  const decomposed = [...character.normalize('NFD')];
  if (decomposed.length === 2) {
    const [base, mark] = decomposed;
    for (let layer = 0; layer < 4; layer++) {
      const accentKey = keys.find((key) => key.layers?.[layer]?.dead === mark);
      if (!accentKey) continue;
      const letter = keySequenceForCharacter(base, language, platform, layout);
      if (letter.length !== 1 || letter[0].dead) continue;
      return [
        { code: accentKey.code, shift: layer % 2 === 1, alt: layer >= 2, dead: mark },
        ...letter,
      ];
    }
  }
  // A dead accent itself requires Space to emit the spacing character.
  for (let layer = 0; layer < 4; layer++) {
    const accentKey = keys.find(
      (key) => key.layers?.[layer]?.dead && key.layers[layer].text === character,
    );
    if (accentKey)
      return [
        {
          code: accentKey.code,
          shift: layer % 2 === 1,
          alt: layer >= 2,
          dead: accentKey.layers?.[layer].dead,
        },
        { code: 'Space', shift: false, alt: false },
      ];
  }
  const altCode =
    platform === 'windows' && language !== 'en' && language !== 'ru'
      ? WINDOWS_ALT_CODES[character]
      : undefined;
  return altCode
    ? [...altCode].map((digit) => ({
        code: `Numpad${digit}`,
        shift: false,
        alt: true,
        altKey: 'AltLeft',
      }))
    : [];
}

const NUMPAD_ROWS = [
  [
    ['NumLock', 'clear'],
    ['NumpadEqual', '='],
    ['NumpadDivide', '/'],
    ['NumpadMultiply', '×'],
  ],
  [
    ['Numpad7', '7'],
    ['Numpad8', '8'],
    ['Numpad9', '9'],
    ['NumpadSubtract', '−'],
  ],
  [
    ['Numpad4', '4'],
    ['Numpad5', '5'],
    ['Numpad6', '6'],
    ['NumpadAdd', '+'],
  ],
  [
    ['Numpad1', '1'],
    ['Numpad2', '2'],
    ['Numpad3', '3'],
    ['NumpadEnter', 'enter'],
  ],
] as const;

export const NUMPAD_KEYS: readonly KeyboardKey[] = [
  ...NUMPAD_ROWS.flatMap((entries, rowIndex) =>
    entries.map(([code, label], column) => ({
      code,
      label,
      x: 856 + 52 * column,
      y: 48 + rowIndex * 53,
      width: 46,
      height: code === 'NumpadEnter' ? 99 : 46,
    })),
  ),
  { code: 'Numpad0', label: '0', x: 856, y: 260, width: 98, height: 46 },
  { code: 'NumpadDecimal', label: '.', x: 960, y: 260, width: 46, height: 46 },
];

// PC numeric keypads reserve the top-right corner for minus and use a tall plus key.
export const WINDOWS_NUMPAD_KEYS: readonly KeyboardKey[] = [
  ...[
    [
      ['NumLock', 'num lock'],
      ['NumpadDivide', '/'],
      ['NumpadMultiply', '×'],
      ['NumpadSubtract', '−'],
    ],
    [
      ['Numpad7', '7'],
      ['Numpad8', '8'],
      ['Numpad9', '9'],
      ['NumpadAdd', '+'],
    ],
    [
      ['Numpad4', '4'],
      ['Numpad5', '5'],
      ['Numpad6', '6'],
    ],
    [
      ['Numpad1', '1'],
      ['Numpad2', '2'],
      ['Numpad3', '3'],
      ['NumpadEnter', 'enter'],
    ],
  ].flatMap((entries, rowIndex) =>
    entries.map(([code, label], column): KeyboardKey => ({
      code,
      label,
      x: 856 + 52 * column,
      y: 48 + rowIndex * 53,
      width: 46,
      kind: code === 'NumLock' ? 'modifier' : undefined,
      height: code === 'NumpadEnter' || code === 'NumpadAdd' ? 99 : 46,
    })),
  ),
  { code: 'Numpad0', label: '0', x: 856, y: 260, width: 98, height: 46 },
  { code: 'NumpadDecimal', label: '.', ru: ',', x: 960, y: 260, width: 46, height: 46 },
];

export function numpadKeysForPlatform(
  platform: KeyboardPlatform,
  language: Language = 'en',
): readonly KeyboardKey[] {
  const keys = platform === 'mac' ? NUMPAD_KEYS : WINDOWS_NUMPAD_KEYS;
  return keys.map((key) =>
    key.code === 'NumpadDecimal' && language !== 'en'
      ? { ...key, label: language === 'ru' && platform === 'mac' ? '.' : ',' }
      : key,
  );
}

interface FingerGroup {
  hand?: 'left' | 'right';
  fill: string;
  stroke: string;
  guidance: string;
  codes: readonly string[];
}

const FINGER_GROUPS: readonly FingerGroup[] = [
  {
    hand: 'left',
    fill: 'var(--finger-pinky-left-fill, #f4e1e6)',
    stroke: 'var(--finger-pinky-left-stroke, #cda8b2)',
    guidance: '#e79aaf',
    codes: [
      'Backquote',
      'Digit1',
      'KeyQ',
      'KeyA',
      'KeyZ',
      'IntlBackslash',
      'Tab',
      'CapsLock',
      'ShiftLeft',
      'ControlLeft',
      'AltLeft',
      'Fn',
    ],
  },
  {
    hand: 'left',
    fill: 'var(--finger-ring-left-fill, #f4e8d5)',
    stroke: 'var(--finger-ring-left-stroke, #ccb58d)',
    guidance: '#e3bc73',
    codes: ['Digit2', 'KeyW', 'KeyS', 'KeyX'],
  },
  {
    hand: 'left',
    fill: 'var(--finger-middle-left-fill, #e8ebd7)',
    stroke: 'var(--finger-middle-left-stroke, #b7bc94)',
    guidance: '#c1cc76',
    codes: ['Digit3', 'KeyE', 'KeyD', 'KeyC'],
  },
  {
    hand: 'left',
    fill: 'var(--finger-index-left-fill, #dcece3)',
    stroke: 'var(--finger-index-left-stroke, #96baaa)',
    guidance: '#78c9a0',
    codes: ['Digit4', 'Digit5', 'KeyR', 'KeyT', 'KeyF', 'KeyG', 'KeyV', 'KeyB'],
  },
  {
    hand: 'right',
    fill: 'var(--finger-index-right-fill, #dcebf0)',
    stroke: 'var(--finger-index-right-stroke, #98b7c3)',
    guidance: '#7ebed9',
    codes: ['Digit6', 'Digit7', 'KeyY', 'KeyU', 'KeyH', 'KeyJ', 'KeyN', 'KeyM'],
  },
  {
    hand: 'right',
    fill: 'var(--finger-middle-right-fill, #e2e3f0)',
    stroke: 'var(--finger-middle-right-stroke, #aaaecd)',
    guidance: '#aaaee0',
    codes: ['Digit8', 'KeyI', 'KeyK', 'Comma'],
  },
  {
    hand: 'right',
    fill: 'var(--finger-ring-right-fill, #eae0ef)',
    stroke: 'var(--finger-ring-right-stroke, #b9a4c4)',
    guidance: '#c4a0d6',
    codes: ['Digit9', 'KeyO', 'KeyL', 'Period'],
  },
  {
    hand: 'right',
    fill: 'var(--finger-pinky-right-fill, #f1e0e6)',
    stroke: 'var(--finger-pinky-right-stroke, #c8a2b1)',
    guidance: '#df9bb6',
    codes: [
      'Digit0',
      'Minus',
      'Equal',
      'Backspace',
      'KeyP',
      'BracketLeft',
      'BracketRight',
      'Backslash',
      'Semicolon',
      'Quote',
      'Enter',
      'Slash',
      'IntlRo',
      'ShiftRight',
      'AltRight',
      'ControlRight',
      'ContextMenu',
    ],
  },
  {
    fill: 'var(--finger-thumb-fill, #ebe8e2)',
    stroke: 'var(--finger-thumb-stroke, #beb8ad)',
    guidance: '#c7b997',
    codes: ['Space', 'MetaLeft', 'MetaRight'],
  },
];

export const FINGER_COLORS: ReadonlyMap<string, FingerGroup> = new Map(
  FINGER_GROUPS.flatMap((group) => group.codes.map((code) => [code, group] as const)),
);

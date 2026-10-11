import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { KeyboardPlatform } from '../../state/keyboard-platform';
import type { KeyboardColorMode, Language } from '../../state/app-settings.store';
import {
  FINGER_COLORS,
  KEYBOARD_ICONS,
  mainKeysForPlatform,
  keySequenceForCharacter,
  type KeyboardStroke,
  numpadKeysForPlatform,
  type KeyboardKey,
  type KeyboardLayoutPreference,
  KEYBOARD_LAYOUT_NAMES,
  resolveKeyboardLayout,
} from './keyboard-layout';

interface KeyLegend {
  text: string;
  x: number;
  y: number;
  className: string;
  anchor: 'start' | 'middle' | 'end';
}

@Component({
  selector: 'app-keyboard',
  templateUrl: './keyboard.html',
  styleUrl: './keyboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'advanceGuidance($event)',
    '(document:compositionend)': 'resetGuidance()',
    '(document:keyup)': 'releaseGuidanceModifier($event)',
    '(document:focusout)': 'resetGuidance()',
    '(window:blur)': 'resetGuidance()',
  },
})
export class Keyboard {
  readonly language = input<Language>('en');
  readonly platform = input<KeyboardPlatform>('mac');
  readonly layout = input<KeyboardLayoutPreference>('auto');
  readonly colorMode = input<KeyboardColorMode>('plain');
  readonly showNumpad = input(false);
  readonly showFunctionRow = input(true);
  readonly part = input<'all' | 'main' | 'numpad'>('all');
  readonly pressedKeys = input<readonly string[]>([]);
  readonly errorKeys = input<readonly string[]>([]);
  readonly enableGuidance = input(true);
  readonly expectedCharacter = input<string | null>(null);
  readonly requiresCorrection = input(false);
  readonly keyColors = input<Readonly<Record<string, string>>>({});

  protected readonly includesMain = computed(() => this.part() !== 'numpad');
  protected readonly includesNumpad = computed(
    () => this.part() === 'numpad' || (this.part() === 'all' && this.showNumpad()),
  );
  protected readonly height = computed(() => (this.showFunctionRow() ? 324 : 294));
  protected readonly viewBox = computed(() =>
    this.part() === 'numpad'
      ? `838 0 238 ${this.height()}`
      : `0 0 ${this.includesNumpad() ? 1076 : 810} ${this.height()}`,
  );
  protected readonly label = computed(() => {
    const names: Record<Language, readonly [string, string, string]> = {
      en: ['Keyboard with English layout', 'Numeric keypad', ', with numeric keypad'],
      ru: ['Клавиатура с русской раскладкой', 'Цифровой блок клавиатуры', ', с цифровым блоком'],
      es: ['Teclado con distribución española', 'Teclado numérico', ', con teclado numérico'],
      pt: ['Teclado com layout brasileiro', 'Teclado numérico', ', com teclado numérico'],
      'pt-PT': ['Teclado com disposição portuguesa', 'Teclado numérico', ', com teclado numérico'],
      it: ['Tastiera con layout italiano', 'Tastierino numerico', ', con tastierino numerico'],
      de: ['Tastatur mit deutscher Belegung', 'Ziffernblock', ', mit Ziffernblock'],
      fr: ['Clavier avec disposition française', 'Pavé numérique', ', avec pavé numérique'],
    };
    const [keyboard, numpad, suffix] = names[this.language()];
    return this.part() === 'numpad'
      ? numpad
      : `${keyboard}, ${KEYBOARD_LAYOUT_NAMES[resolveKeyboardLayout(this.language(), this.layout())]}, ${this.platform() === 'mac' ? 'macOS' : 'Windows'}` +
          (this.includesNumpad() ? suffix : '');
  });

  private readonly sequenceProgress = signal<{ target: string; step: number } | null>(null);
  private readonly guidanceTarget = computed(
    () => `${this.language()}:${this.platform()}:${this.layout()}:${this.expectedCharacter()}`,
  );
  private readonly sequence = computed(() =>
    keySequenceForCharacter(
      this.expectedCharacter() ?? '',
      this.language(),
      this.platform(),
      this.layout(),
    ),
  );
  private readonly guidanceStep = computed(() => {
    const progress = this.sequenceProgress();
    return progress?.target === this.guidanceTarget() ? progress.step : 0;
  });
  protected readonly sequenceHint = computed(() => {
    const sequence = this.sequence();
    if (!this.enableGuidance() || sequence.length < 2) return null;
    if (sequence.every((stroke) => stroke.altKey === 'AltLeft'))
      return `Alt + ${sequence.map((stroke) => stroke.code.replace('Numpad', '')).join('')}`;
    return sequence
      .map((stroke) => {
        const key = mainKeysForPlatform(this.platform(), this.language(), this.layout()).find(
          (key) => key.code === stroke.code,
        );
        const layer = key?.layers?.[(stroke.alt ? 2 : 0) + (stroke.shift ? 1 : 0)];
        const modifiers = [
          stroke.alt ? (this.platform() === 'mac' ? '⌥' : 'AltGr') : '',
          stroke.shift ? '⇧' : '',
        ].filter(Boolean);
        return [
          ...modifiers,
          layer?.text || (stroke.code === 'Space' ? '␣' : key?.label || ''),
        ].join(' + ');
      })
      .join(' → ');
  });

  protected advanceGuidance(event: KeyboardEvent): void {
    if (!this.enableGuidance() || event.repeat) return;
    if (event.key === 'Escape' || event.key === 'Backspace') {
      this.resetGuidance();
      return;
    }
    const sequence = this.sequence();
    if (sequence.length < 2) return;
    const step = this.guidanceStep();
    const stroke = sequence[step];
    if (!stroke || event.code !== stroke.code) return;
    if (
      (stroke.dead &&
        event.key === 'Dead' &&
        event.shiftKey === stroke.shift &&
        event.altKey === stroke.alt) ||
      (stroke.altKey === 'AltLeft' && event.altKey && !event.ctrlKey && !event.metaKey)
    )
      this.sequenceProgress.set({ target: this.guidanceTarget(), step: step + 1 });
  }

  protected releaseGuidanceModifier(event: KeyboardEvent): void {
    if (event.key === 'Alt' && this.sequence().some((stroke) => stroke.altKey === 'AltLeft'))
      this.resetGuidance();
  }

  protected resetGuidance(): void {
    this.sequenceProgress.set(null);
  }

  protected readonly keys = computed(() => {
    const language = this.language();
    const pressed = new Set(this.pressedKeys());
    const errors = new Set(this.errorKeys());
    const guidance = this.enableGuidance()
      ? this.requiresCorrection()
        ? new Set(['Backspace'])
        : guidanceKeys(this.sequence(), this.guidanceStep(), this.platform())
      : new Set<string>();
    const customColors = this.keyColors();
    const useFingerColors = this.colorMode() === 'fingers';
    const showFunctionRow = this.showFunctionRow();
    const definitions = [
      ...(this.includesMain() ? mainKeysForPlatform(this.platform(), language, this.layout()) : []),
      ...(this.includesNumpad() ? numpadKeysForPlatform(this.platform(), language) : []),
    ].filter((key) => showFunctionRow || key.kind !== 'function');
    return definitions.map((key) => {
      const isPressed = pressed.has(key.code);
      const isError = isPressed && errors.has(key.code);
      const isGuided = guidance.has(key.code);
      const pressedColor = isError ? 'var(--error, #e2486c)' : 'var(--success, #53aa80)';
      const finger = useFingerColors ? FINGER_COLORS.get(key.code) : undefined;
      const customColor = customColors[key.code];
      const guidanceFill = isGuided
        ? finger
          ? finger.guidance
          : 'var(--keyboard-guidance-fill, #e8bd5a)'
        : null;
      const guidanceStroke = isGuided ? 'var(--keyboard-guidance-stroke, #71511b)' : null;
      return {
        ...key,
        pressed: isPressed,
        error: isError,
        guided: isGuided,
        fill: isPressed ? pressedColor : guidanceFill || customColor || finger?.fill || null,
        stroke: isPressed ? pressedColor : guidanceStroke || customColor || finger?.stroke || null,
        ink: isPressed
          ? 'var(--on-accent, #ffffff)'
          : isGuided
            ? '#2d291f'
            : customColor
              ? '#4b4946'
              : null,
        transform: `translate(${key.x} ${key.y - (showFunctionRow ? 0 : 30)})`,
        iconTransform: iconTransform(key),
        shapes: key.icon ? KEYBOARD_ICONS[key.icon] : [],
        legends: keyLegends(key, this.platform()),
        homing:
          key.code === 'KeyF' || key.code === 'KeyJ'
            ? `M${key.width / 2 - 3.5} ${key.height - 8}h7`
            : null,
      };
    });
  });
}

function guidanceKeys(
  sequence: readonly KeyboardStroke[],
  step: number,
  platform: KeyboardPlatform,
): Set<string> {
  const stroke = sequence[step];
  if (!stroke) return sequence.at(-1)?.altKey === 'AltLeft' ? new Set(['AltLeft']) : new Set();
  const codes = new Set([stroke.code]);
  const oppositeHand = FINGER_COLORS.get(stroke.code)?.hand === 'right' ? 'Left' : 'Right';
  if (stroke.shift) codes.add(`Shift${oppositeHand}`);
  if (stroke.alt)
    codes.add(stroke.altKey ?? (platform === 'mac' ? `Alt${oppositeHand}` : 'AltRight'));
  return codes;
}

function iconTransform(key: KeyboardKey): string {
  if (key.kind === 'arrow') return `translate(${key.width / 2} ${key.height / 2 - 3})`;
  if (key.kind === 'function') {
    const scale = key.iconScale ?? 1;
    const x = key.code === 'Power' ? key.width / 2 - 5 : key.width / 2 - 7 * scale;
    const y = key.code === 'Power' ? 6 : 8 - 7 * scale;
    return `translate(${x} ${y}) scale(${scale})`;
  }
  return `translate(${rightAligned(key) ? key.width - 21 : 8} 7) scale(.78)`;
}

function rightAligned(key: KeyboardKey): boolean {
  return key.code.endsWith('Right') || key.code === 'Backspace' || key.code === 'Enter';
}

function keyLegends(key: KeyboardKey, platform: KeyboardPlatform): KeyLegend[] {
  const { label, shifted } = key;
  if (key.kind === 'function') {
    if (!label) return [];
    return key.code === 'Escape'
      ? [{ text: label, x: 8, y: 15.5, className: 'modifier', anchor: 'start' }]
      : [
          {
            text: label,
            x: key.width / 2,
            y: platform === 'windows' ? 15.5 : 21,
            className: 'function-label',
            anchor: 'middle',
          },
        ];
  }
  if (key.kind === 'modifier') {
    const right = rightAligned(key);
    const x = right ? key.width - 8 : 8;
    const anchor = right ? 'end' : 'start';
    const legends: KeyLegend[] = [
      { text: label, x, y: key.height - 9, className: 'modifier', anchor },
    ];
    if (platform === 'mac' && key.code.startsWith('Meta'))
      legends.unshift({ text: '⌘', x, y: 19, className: 'command-symbol', anchor });
    return legends;
  }
  const alternates: KeyLegend[] = [
    ...(key.alternate
      ? [
          {
            text: key.alternate,
            x: key.width - 6,
            y: 35,
            className: `alternate${key.layers?.[2].dead ? ' dead' : ''}`,
            anchor: 'end' as const,
          },
        ]
      : []),
    ...(key.alternateShifted
      ? [
          {
            text: key.alternateShifted,
            x: key.width - 6,
            y: 13,
            className: `alternate${key.layers?.[3].dead ? ' dead' : ''}`,
            anchor: 'end' as const,
          },
        ]
      : []),
  ];
  const x = alternates.length ? 13 : key.width / 2;
  if (shifted)
    return [
      {
        text: shifted,
        x,
        y: 15,
        className: `shifted${key.layers?.[1].dead ? ' dead' : ''}`,
        anchor: 'middle',
      },
      {
        text: label,
        x,
        y: 34,
        className: `number${key.layers?.[0].dead ? ' dead' : ''}`,
        anchor: 'middle',
      },
      ...alternates,
    ];
  return label
    ? [
        {
          text: label,
          x: alternates.length ? 15 : key.width / 2,
          y: key.height / 2 + 5,
          className: `legend${key.layers?.[0].dead ? ' dead' : ''}`,
          anchor: 'middle',
        },
        ...alternates,
      ]
    : alternates;
}

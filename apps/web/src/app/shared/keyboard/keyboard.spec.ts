import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Keyboard } from './keyboard';

describe('Keyboard', () => {
  let fixture: ComponentFixture<Keyboard>;

  beforeEach(() => {
    fixture = TestBed.createComponent(Keyboard);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
  });

  function key(code: string): SVGGElement {
    return fixture.nativeElement.querySelector(`[data-code="${code}"]`);
  }

  function legends(code: string): string[] {
    return [...key(code).querySelectorAll('text')].map((text) => text.textContent ?? '');
  }

  it('switches letters and shifted punctuation without moving physical keys', () => {
    expect(fixture.nativeElement.querySelectorAll('[data-code]')).toHaveLength(78);
    const position = key('KeyQ').getAttribute('transform');
    expect(legends('KeyQ')).toEqual(['Q']);
    expect(legends('Digit3')).toEqual(['#', '3']);
    expect(legends('Backquote')).toEqual(['~', '`']);

    fixture.componentRef.setInput('language', 'ru');
    fixture.detectChanges();

    expect(legends('KeyQ')).toEqual(['Й']);
    expect(legends('Digit3')).toEqual(['№', '3']);
    expect(legends('Backquote')).toEqual(['[', ']']);
    expect(legends('Backslash')).toEqual(['Ё']);
    expect(legends('Slash')).toEqual(['?', '/']);
    expect(legends('Digit6')).toEqual([',', '6']);
    expect(legends('Digit7')).toEqual(['.', '7']);
    expect(key('KeyQ').getAttribute('transform')).toBe(position);
    expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-label')).toContain(
      'русской',
    );
  });

  it('moves guidance with an explicit layout and preserves physical feedback', () => {
    fixture.componentRef.setInput('layout', 'dvorak');
    fixture.componentRef.setInput('expectedCharacter', 'e');
    fixture.detectChanges();
    expect(legends('KeyD')).toEqual(['E']);
    expect(key('KeyD').classList.contains('guided')).toBe(true);
    expect(key('KeyE').classList.contains('guided')).toBe(false);
    fixture.componentRef.setInput('layout', 'colemak');
    fixture.detectChanges();
    expect(legends('KeyK')).toEqual(['E']);
    expect(key('KeyK').classList.contains('guided')).toBe(true);
    expect(key('KeyD').classList.contains('guided')).toBe(false);
    expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-label')).toContain(
      'Colemak',
    );
  });

  it('lets custom colors override finger guidance and pressed keys override both', () => {
    fixture.componentRef.setInput('colorMode', 'fingers');
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe(
      'var(--finger-index-left-fill, #dcece3)',
    );
    expect(key('KeyJ').style.getPropertyValue('--key-fill')).toBe(
      'var(--finger-index-right-fill, #dcebf0)',
    );

    fixture.componentRef.setInput('keyColors', { KeyF: '#e2486c', ArrowUp: '#ffe080' });
    fixture.componentRef.setInput('pressedKeys', ['KeyF', 'ShiftLeft']);
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('var(--success, #53aa80)');
    expect(key('KeyF').style.getPropertyValue('--key-ink')).toBe('var(--on-accent, #ffffff)');
    expect(key('ShiftLeft').classList.contains('pressed')).toBe(true);
    expect(key('ArrowUp').style.getPropertyValue('--key-fill')).toBe('#ffe080');

    fixture.componentRef.setInput('pressedKeys', []);
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('#e2486c');
    expect(key('KeyF').style.getPropertyValue('--key-ink')).toBe('#4b4946');
    expect(key('ShiftLeft').classList.contains('pressed')).toBe(false);

    fixture.componentRef.setInput('keyColors', {});
    fixture.componentRef.setInput('colorMode', 'plain');
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('');
  });

  it('includes the numeric keypad only on request and preserves the main geometry', () => {
    const svg: SVGSVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 810 324');
    expect(key('NumpadEnter')).toBeNull();
    const spacePosition = key('Space').getAttribute('transform');

    fixture.componentRef.setInput('showNumpad', true);
    fixture.componentRef.setInput('pressedKeys', ['NumpadEnter']);
    fixture.detectChanges();
    expect(svg.getAttribute('viewBox')).toBe('0 0 1076 324');
    expect(fixture.nativeElement.querySelectorAll('[data-code]')).toHaveLength(96);
    expect(key('Space').getAttribute('transform')).toBe(spacePosition);
    expect(key('NumpadEnter').querySelector('rect')?.getAttribute('height')).toBe('99');
    expect(key('NumpadEnter').classList.contains('pressed')).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('[tabindex], button')).toHaveLength(0);

    fixture.componentRef.setInput('showNumpad', false);
    fixture.detectChanges();
    expect(key('NumpadEnter')).toBeNull();
    expect(svg.getAttribute('viewBox')).toBe('0 0 810 324');
  });

  it('marks only held error keys red above finger and custom colors, then restores their base colors', () => {
    fixture.componentRef.setInput('colorMode', 'fingers');
    fixture.componentRef.setInput('keyColors', { KeyF: '#ffe080' });
    fixture.componentRef.setInput('pressedKeys', ['KeyF', 'KeyJ', 'KeyA']);
    fixture.componentRef.setInput('errorKeys', ['KeyF', 'KeyJ', 'KeyQ']);
    fixture.detectChanges();

    for (const code of ['KeyF', 'KeyJ']) {
      expect(key(code).classList.contains('error')).toBe(true);
      expect(key(code).style.getPropertyValue('--key-fill')).toBe('var(--error, #e2486c)');
      expect(key(code).style.getPropertyValue('--key-stroke')).toBe('var(--error, #e2486c)');
      expect(key(code).style.getPropertyValue('--key-ink')).toBe('var(--on-accent, #ffffff)');
    }
    expect(key('KeyA').classList.contains('error')).toBe(false);
    expect(key('KeyA').style.getPropertyValue('--key-fill')).toBe('var(--success, #53aa80)');
    expect(key('KeyQ').classList.contains('error')).toBe(false);

    fixture.componentRef.setInput('pressedKeys', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.pressed, .error')).toHaveLength(0);
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('#ffe080');
    expect(key('KeyJ').style.getPropertyValue('--key-fill')).toBe(
      'var(--finger-index-right-fill, #dcebf0)',
    );
  });

  it('hides the entire function row and compacts both keyboard sections together', () => {
    fixture.componentRef.setInput('showNumpad', true);
    fixture.componentRef.setInput('showFunctionRow', false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('svg').getAttribute('viewBox')).toBe('0 0 1076 294');
    expect(key('Escape')).toBeNull();
    expect(key('F1')).toBeNull();
    expect(key('F12')).toBeNull();
    expect(key('Power')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-code]')).toHaveLength(82);
    expect(key('Digit1').getAttribute('transform')).toBe('translate(70 18)');
    expect(key('NumLock').getAttribute('transform')).toBe('translate(856 18)');
    expect(key('Space').getAttribute('transform')).toBe('translate(239 230)');
    expect(key('Numpad0').getAttribute('transform')).toBe('translate(856 230)');
    const chassis = fixture.nativeElement.querySelectorAll('.chassis');
    expect([...chassis].every((element) => element.getAttribute('height') === '293')).toBe(true);

    fixture.componentRef.setInput('showFunctionRow', true);
    fixture.detectChanges();
    expect(key('Escape')).not.toBeNull();
    expect(key('Digit1').getAttribute('transform')).toBe('translate(70 48)');
    expect(key('NumLock').getAttribute('transform')).toBe('translate(856 48)');
  });

  it('renders the main and numeric sections independently for separate drawer motion', () => {
    fixture.componentRef.setInput('part', 'main');
    fixture.componentRef.setInput('showNumpad', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('svg').getAttribute('viewBox')).toBe('0 0 810 324');
    expect(fixture.nativeElement.querySelectorAll('[data-code]')).toHaveLength(78);
    expect(fixture.nativeElement.querySelectorAll('.chassis')).toHaveLength(1);
    expect(key('KeyQ')).not.toBeNull();
    expect(key('NumpadEnter')).toBeNull();

    fixture.componentRef.setInput('part', 'numpad');
    fixture.componentRef.setInput('showNumpad', false);
    fixture.componentRef.setInput('showFunctionRow', false);
    fixture.componentRef.setInput('pressedKeys', ['NumpadEnter']);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('svg').getAttribute('viewBox')).toBe(
      '838 0 238 294',
    );
    expect(fixture.nativeElement.querySelectorAll('[data-code]')).toHaveLength(18);
    expect(fixture.nativeElement.querySelectorAll('.chassis')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.numpad-chassis')).not.toBeNull();
    expect(key('KeyQ')).toBeNull();
    expect(key('NumpadEnter').classList.contains('pressed')).toBe(true);
    expect(key('NumpadEnter').getAttribute('transform')).toBe('translate(1012 177)');
  });

  it.each([
    ['en', 'a', ['KeyA']],
    ['en', 'A', ['KeyA', 'ShiftRight']],
    ['en', 'Y', ['KeyY', 'ShiftLeft']],
    ['en', '@', ['Digit2', 'ShiftRight']],
    ['en', '^', ['Digit6', 'ShiftLeft']],
    ['ru', 'ф', ['KeyA']],
    ['ru', 'Ё', ['Backslash', 'ShiftLeft']],
    ['ru', 'е\u0308', ['Backslash']],
    ['ru', '№', ['Digit3', 'ShiftRight']],
    ['ru', ',', ['Digit6', 'ShiftLeft']],
    ['en', '\n', ['Enter']],
    ['en', '\t', ['Space']],
    ['en', ' ', ['Space']],
    ['en', 'ё', []],
    ['ru', 'a', []],
    ['en', '🙂', []],
  ])(
    'guides %s character %j using its physical key and opposite-hand Shift',
    (language, character, codes) => {
      fixture.componentRef.setInput('language', language);
      fixture.componentRef.setInput('expectedCharacter', character);
      fixture.detectChanges();
      const guided = [...fixture.nativeElement.querySelectorAll('.guided')].map((element) =>
        element.getAttribute('data-code'),
      );
      expect(guided.sort()).toEqual([...codes].sort());
    },
  );

  it('strengthens the target finger hue and restores guidance after a press or error', () => {
    fixture.componentRef.setInput('expectedCharacter', 'f');
    fixture.detectChanges();
    const plainGuidance = key('KeyF').style.getPropertyValue('--key-fill');
    expect(plainGuidance).toBe('var(--keyboard-guidance-fill, #e8bd5a)');

    fixture.componentRef.setInput('colorMode', 'fingers');
    fixture.detectChanges();
    const fingerGuidance = key('KeyF').style.getPropertyValue('--key-fill');
    expect(fingerGuidance).toBe('#78c9a0');
    expect(key('KeyG').style.getPropertyValue('--key-fill')).toBe(
      'var(--finger-index-left-fill, #dcece3)',
    );
    fixture.componentRef.setInput('pressedKeys', ['KeyF']);
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('var(--success, #53aa80)');
    fixture.componentRef.setInput('errorKeys', ['KeyF']);
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe('var(--error, #e2486c)');
    fixture.componentRef.setInput('pressedKeys', []);
    fixture.detectChanges();
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe(fingerGuidance);

    fixture.componentRef.setInput('enableGuidance', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.guided')).toHaveLength(0);
    expect(key('KeyF').style.getPropertyValue('--key-fill')).toBe(
      'var(--finger-index-left-fill, #dcece3)',
    );
  });

  it('switches platform legends, modifier positions and the numeric keypad together', () => {
    fixture.componentRef.setInput('platform', 'windows');
    fixture.componentRef.setInput('language', 'ru');
    fixture.componentRef.setInput('showNumpad', true);
    fixture.detectChanges();

    expect(legends('MetaLeft')).toEqual(['Win']);
    expect(legends('AltLeft')).toEqual(['alt']);
    expect(legends('ControlRight')).toEqual(['ctrl']);
    expect(key('Fn')).toBeNull();
    expect(key('MetaRight')).toBeNull();
    expect(key('Power')).toBeNull();
    expect(key('Delete')).not.toBeNull();
    expect(legends('Backquote')).toEqual(['Ё']);
    expect(legends('Backslash')).toEqual(['/', '\\']);
    expect(legends('Digit6')).toEqual([':', '6']);
    expect(legends('Slash')).toEqual([',', '.']);
    expect(key('NumpadEqual')).toBeNull();
    expect(key('NumpadAdd').querySelector('rect')?.getAttribute('height')).toBe('99');
    expect(key('NumpadSubtract').getAttribute('transform')).toBe('translate(1012 48)');
    expect(legends('NumpadDecimal')).toEqual([',']);
    expect(fixture.nativeElement.querySelectorAll('.command-symbol')).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('svg').getAttribute('data-platform')).toBe(
      'windows',
    );
  });

  it.each([
    ['mac', ',', ['Digit6', 'ShiftLeft']],
    ['mac', '.', ['Digit7', 'ShiftLeft']],
    ['mac', ':', ['Digit5', 'ShiftRight']],
    ['mac', ';', ['Digit8', 'ShiftLeft']],
    ['mac', '%', ['Digit4', 'ShiftRight']],
    ['mac', '?', ['Slash', 'ShiftLeft']],
    ['windows', ',', ['Slash', 'ShiftLeft']],
    ['windows', '.', ['Slash']],
    ['windows', ':', ['Digit6', 'ShiftLeft']],
    ['windows', ';', ['Digit4', 'ShiftRight']],
    ['windows', '%', ['Digit5', 'ShiftRight']],
    ['windows', '?', ['Digit7', 'ShiftLeft']],
    ['windows', 'ё', ['Backquote']],
  ])('guides Russian %s punctuation %j', (platform, character, expected) => {
    fixture.componentRef.setInput('platform', platform);
    fixture.componentRef.setInput('language', 'ru');
    fixture.componentRef.setInput('expectedCharacter', character);
    fixture.detectChanges();
    const codes = [...fixture.nativeElement.querySelectorAll('.guided')].map((element) =>
      element.getAttribute('data-code'),
    );
    expect(codes.sort()).toEqual([...expected].sort());
  });

  it('keeps guidance visible above custom colors and readable in both color modes', () => {
    fixture.componentRef.setInput('keyColors', { KeyA: '#ffffff' });
    fixture.componentRef.setInput('expectedCharacter', 'a');
    fixture.detectChanges();
    expect(key('KeyA').style.getPropertyValue('--key-fill')).toBe(
      'var(--keyboard-guidance-fill, #e8bd5a)',
    );
    expect(key('KeyA').style.getPropertyValue('--key-ink')).toBe('#2d291f');
    fixture.componentRef.setInput('colorMode', 'fingers');
    fixture.detectChanges();
    expect(key('KeyA').style.getPropertyValue('--key-fill')).toBe('#e79aaf');
    expect(key('KeyA').style.getPropertyValue('--key-ink')).toBe('#2d291f');
    fixture.componentRef.setInput('enableGuidance', false);
    fixture.detectChanges();
    expect(key('KeyA').style.getPropertyValue('--key-fill')).toBe('#ffffff');
  });

  it('guides Backspace before the required character while a correction is pending', () => {
    fixture.componentRef.setInput('expectedCharacter', 'A');
    fixture.componentRef.setInput('requiresCorrection', true);
    fixture.detectChanges();

    expect(key('Backspace').classList.contains('guided')).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.guided')).toHaveLength(1);
    expect(key('KeyA').classList.contains('guided')).toBe(false);
    expect(key('ShiftRight').classList.contains('guided')).toBe(false);

    fixture.componentRef.setInput('requiresCorrection', false);
    fixture.detectChanges();
    expect(key('Backspace').classList.contains('guided')).toBe(false);
    expect(key('KeyA').classList.contains('guided')).toBe(true);
    expect(key('ShiftRight').classList.contains('guided')).toBe(true);

    fixture.componentRef.setInput('requiresCorrection', true);
    fixture.componentRef.setInput('enableGuidance', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.guided')).toHaveLength(0);
  });
});

// Dead keys produce no committed text until the following letter. Guidance must
// advance during that interval, rather than asking the learner to press the accent twice.
describe('localized keyboard guidance', () => {
  let fixture: ComponentFixture<Keyboard>;
  beforeEach(() => {
    fixture = TestBed.createComponent(Keyboard);
  });
  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
  });
  const guided = () =>
    [...fixture.nativeElement.querySelectorAll('.guided')]
      .map((element) => element.getAttribute('data-code'))
      .sort();

  it('moves from the Spanish accent key to its letter during composition', () => {
    fixture.componentRef.setInput('language', 'es');
    fixture.componentRef.setInput('platform', 'windows');
    fixture.componentRef.setInput('expectedCharacter', 'Á');
    fixture.detectChanges();
    expect(guided()).toEqual(['Quote']);
    expect(fixture.nativeElement.querySelector('.sequence-hint').textContent).toContain(
      '´ → ⇧ + A',
    );
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Dead', code: 'Quote', shiftKey: true }),
    );
    fixture.detectChanges();
    expect(guided()).toEqual(['Quote']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Dead', code: 'Quote' }));
    fixture.detectChanges();
    expect(guided()).toEqual(['KeyA', 'ShiftRight']);
    document.dispatchEvent(new CompositionEvent('compositionend', { data: 'Á' }));
    fixture.componentRef.setInput('expectedCharacter', 'ñ');
    fixture.detectChanges();
    expect(guided()).toEqual(['Semicolon']);
    expect(fixture.nativeElement.querySelector('.sequence-hint')).toBeNull();
  });

  it.each([
    ['windows', 'Backslash'],
    ['mac', 'Quote'],
  ] as const)('renders Portugal ISO and advances its tilde key on %s', (platform, code) => {
    fixture.componentRef.setInput('language', 'pt-PT');
    fixture.componentRef.setInput('platform', platform);
    fixture.componentRef.setInput('expectedCharacter', 'ã');
    fixture.detectChanges();
    expect(guided()).toEqual([code]);
    expect(fixture.nativeElement.querySelector('[data-code="IntlBackslash"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-code="IntlRo"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-label')).toContain(
      'portuguesa',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Dead', code }));
    fixture.detectChanges();
    expect(guided()).toEqual(['KeyA']);
  });

  it('renders AZERTY with the real shifted number instead of inventing an accented capital', () => {
    fixture.componentRef.setInput('language', 'fr');
    fixture.componentRef.setInput('platform', 'windows');
    fixture.componentRef.setInput('expectedCharacter', '2');
    fixture.detectChanges();
    expect(guided()).toEqual(['Digit2', 'ShiftRight']);
    const legends = [
      ...fixture.nativeElement.querySelector('[data-code="Digit2"]').querySelectorAll('text'),
    ].map((text) => text.textContent);
    expect(legends.slice(0, 2)).toEqual(['2', 'é']);
    expect(fixture.nativeElement.querySelector('[data-code="KeyQ"] text').textContent).toBe('A');
  });

  it('guides Windows Alt codes with left Alt and advances the numeric digit', () => {
    fixture.componentRef.setInput('language', 'it');
    fixture.componentRef.setInput('platform', 'windows');
    fixture.componentRef.setInput('showNumpad', true);
    fixture.componentRef.setInput('expectedCharacter', 'È');
    fixture.detectChanges();
    expect(guided()).toEqual(['AltLeft', 'Numpad0']);
    expect(fixture.nativeElement.querySelector('.sequence-hint').textContent).toContain(
      'Alt + 0200',
    );
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Insert', code: 'Numpad0', altKey: true }),
    );
    fixture.detectChanges();
    expect(guided()).toEqual(['AltLeft', 'Numpad2']);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft' }));
    fixture.detectChanges();
    expect(guided()).toEqual(['AltLeft', 'Numpad0']);
  });

  it('shows German umlauts, swapped Z/Y and alternate Option characters', () => {
    fixture.componentRef.setInput('language', 'de');
    fixture.componentRef.setInput('platform', 'mac');
    fixture.componentRef.setInput('expectedCharacter', 'Ü');
    fixture.detectChanges();
    expect(guided()).toEqual(['BracketLeft', 'ShiftLeft']);
    const text = (code: string) =>
      fixture.nativeElement.querySelector(`[data-code="${code}"] text`).textContent;
    expect(text('KeyY')).toBe('Z');
    expect(text('KeyZ')).toBe('Y');
    expect(text('BracketLeft')).toBe('Ü');
    expect(fixture.nativeElement.querySelector('[data-code="IntlBackslash"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-label')).toContain(
      'deutscher',
    );
  });
});

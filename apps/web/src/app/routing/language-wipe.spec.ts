import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageWipe } from './language-wipe';

describe('LanguageWipe', () => {
  let frame: FrameRequestCallback;
  let renders: Array<() => void>;
  let animations: Array<{
    element: Element;
    frames: Keyframe[];
    options: KeyframeAnimationOptions;
    resolve: () => void;
    cancel: ReturnType<typeof vi.fn>;
  }>;
  let highlights: Map<string, Highlight>;
  let highlightDescriptor: PropertyDescriptor | undefined;
  let registryDescriptor: PropertyDescriptor | undefined;
  let originalBody: string;
  let wipes: LanguageWipe[];

  beforeEach(() => {
    vi.useFakeTimers();
    originalBody = document.body.innerHTML;
    document.body.innerHTML =
      '<app-root><h1>Welcome back</h1><button>Sign in</button><input value="private@example.test"><textarea>Private text</textarea><span class="email">private@example.test</span><app-typing-text>Keep my exercise</app-typing-text><svg><text>Icon</text></svg></app-root>';
    highlights = new Map();
    renders = [];
    animations = [];
    wipes = [];
    highlightDescriptor = Object.getOwnPropertyDescriptor(window, 'Highlight');
    registryDescriptor = Object.getOwnPropertyDescriptor(window.CSS, 'highlights');
    Object.defineProperty(window, 'Highlight', {
      configurable: true,
      value: class extends Set {
        constructor(...ranges: Range[]) {
          super(ranges);
        }
      },
    });
    Object.defineProperty(window.CSS, 'highlights', { configurable: true, value: highlights });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frame = callback;
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(100, 100, 300, 20),
    ] as unknown as DOMRectList);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(80, 80, 400, 300),
    );
    const rangeRect = function (this: Range) {
      return new DOMRect(
        100 + this.startOffset * 8,
        100,
        Math.max(1, this.endOffset - this.startOffset) * 8,
        20,
      );
    };
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: vi.fn(() => [new DOMRect(100, 100, 300, 20)]),
    });
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: vi.fn(rangeRect),
    });
    const closest = Element.prototype.closest;
    vi.spyOn(Element.prototype, 'closest').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return closest.call(this, selector.includes(':popover-open') ? 'dialog[open]' : selector);
    });
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: vi.fn(function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
        let resolve!: () => void;
        let reject!: () => void;
        const finished = new Promise<void>((done, fail) => {
          resolve = done;
          reject = fail;
        });
        const cancel = vi.fn(reject);
        animations.push({ element: this, frames, options, resolve, cancel });
        return { finished, cancel, startTime: 0 };
      }),
    });
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: 10 } });
  });

  afterEach(() => {
    wipes.forEach((wipe) => wipe.cancel(false));
    document.body.innerHTML = originalBody;
    delete document.documentElement.dataset['languageWipe'];
    vi.restoreAllMocks();
    vi.useRealTimers();
    for (const [object, property, descriptor] of [
      [window, 'Highlight', highlightDescriptor],
      [window.CSS, 'highlights', registryDescriptor],
    ] as const) {
      if (descriptor) Object.defineProperty(object, property, descriptor);
      else Reflect.deleteProperty(object, property);
    }
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
    Reflect.deleteProperty(Element.prototype, 'animate');
    Reflect.deleteProperty(document, 'timeline');
  });

  function start(update = vi.fn()) {
    const finished = vi.fn();
    const wipe = new LanguageWipe(document, update, (callback) => renders.push(callback), finished);
    wipes.push(wipe);
    expect(wipe.start()).toBe(true);
    frame(0);
    return { wipe, update, finished };
  }

  async function completeAnimations() {
    animations.forEach((animation) => animation.resolve());
    await Promise.resolve();
    await Promise.resolve();
  }

  it('erases, loads for 700ms and writes new labels more slowly without copying private values or exercises', async () => {
    const input = document.querySelector('input')!;
    input.focus();
    const { update, finished } = start(
      vi.fn(() => {
        document.querySelector('h1')!.textContent = 'Bienvenue';
        document.querySelector('button')!.textContent = 'Connexion';
      }),
    );
    expect(update).not.toHaveBeenCalled();
    expect(document.querySelector('div[data-language-wipe]')?.textContent).toBe(
      'Welcome backSign in',
    );
    expect(animations[0].frames).toEqual([
      { clipPath: 'inset(0 0% 0 0)' },
      { clipPath: 'inset(0 100% 0 0)' },
    ]);
    expect(animations[0].options.duration).toBe(185);
    await completeAnimations();
    expect(update).toHaveBeenCalledOnce();
    expect(renders).toHaveLength(1);
    renders[0]();
    expect(document.querySelector('div[data-language-wipe]')?.textContent).toBe(
      'BienvenueConnexion',
    );
    expect(document.documentElement.dataset['languageWipe']).toBe('loading');
    expect(animations).toHaveLength(2);
    expect(
      document.querySelector<HTMLElement>('div[data-language-wipe] > span')!.style.clipPath,
    ).toBe('inset(0 100% 0 0)');
    await vi.advanceTimersByTimeAsync(699);
    expect(document.documentElement.dataset['languageWipe']).toBe('loading');
    expect(animations).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(document.documentElement.dataset['languageWipe']).toBe('in');
    expect(animations.at(-1)!.frames).toEqual([
      { clipPath: 'inset(0 100% 0 0)' },
      { clipPath: 'inset(0 0% 0 0)' },
    ]);
    expect(animations.at(-1)!.options.duration).toBe(850);
    await completeAnimations();
    expect(highlights.size).toBe(0);
    expect(document.querySelector('div[data-language-wipe]')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('private@example.test');
    expect(document.querySelector('app-typing-text')?.textContent).toBe('Keep my exercise');
    expect(finished).toHaveBeenCalledOnce();
  });

  it('cancels the loading timer without reviving copies after an interruption', async () => {
    const { wipe, update, finished } = start();
    await completeAnimations();
    renders[0]();
    expect(document.documentElement.dataset['languageWipe']).toBe('loading');
    wipe.cancel(true);
    await vi.advanceTimersByTimeAsync(700);
    expect(update).toHaveBeenCalledOnce();
    expect(finished).toHaveBeenCalledOnce();
    expect(animations).toHaveLength(2);
    expect(document.documentElement.dataset['languageWipe']).toBeUndefined();
    expect(document.querySelector('div[data-language-wipe]')).toBeNull();
  });

  it('places settings copies within the open dialog top layer', () => {
    document.querySelector('app-root')!.innerHTML =
      '<dialog open><h2>Settings</h2><button>Done</button></dialog>';
    start();
    expect(document.querySelector('dialog > div[data-language-wipe]')?.textContent).toBe(
      'SettingsDone',
    );
  });

  it('keeps clipped history labels hidden while including visible mobile labels', () => {
    document.querySelector('app-root')!.innerHTML =
      '<span class="metric-label" style="clip-path:inset(50%)">Hidden score</span><span class="metric-label" style="clip-path:none">Visible speed</span>';
    start();
    expect(document.querySelector('div[data-language-wipe]')?.textContent).toBe('Visible speed');
  });

  it('lets the closing language popover settle scroll before taking the first snapshot', () => {
    const update = vi.fn();
    const wipe = new LanguageWipe(document, update, vi.fn(), vi.fn());
    wipes.push(wipe);
    expect(wipe.start()).toBe(true);
    document.dispatchEvent(new Event('scroll'));
    expect(update).not.toHaveBeenCalled();
    frame(0);
    expect(document.documentElement.dataset['languageWipe']).toBe('out');
    expect(highlights.size).toBe(1);
    document.dispatchEvent(new Event('scroll'));
    expect(update).toHaveBeenCalledOnce();
    expect(highlights.size).toBe(0);
  });

  it.each(['resize', 'scroll', 'visibilitychange'])(
    'commits and removes every visual artifact on %s',
    async (event) => {
      const { update, finished } = start();
      (event === 'resize' ? window : document).dispatchEvent(new Event(event));
      await Promise.resolve();
      expect(update).toHaveBeenCalledOnce();
      expect(highlights.size).toBe(0);
      expect(document.querySelector('div[data-language-wipe]')).toBeNull();
      expect(document.documentElement.dataset['languageWipe']).toBeUndefined();
      expect(finished).toHaveBeenCalledOnce();
    },
  );

  it('does not let a cancelled render or animation clear the newer wipe', async () => {
    const old = start();
    await completeAnimations();
    old.wipe.cancel(false);
    const current = start();
    const layer = document.querySelector('div[data-language-wipe]');
    renders[0]();
    old.wipe.cancel(true);
    await Promise.resolve();
    expect(document.querySelector('div[data-language-wipe]')).toBe(layer);
    expect(highlights.size).toBe(1);
    expect(current.update).not.toHaveBeenCalled();
  });

  it('has a fail-safe when rendering never returns and preserves an uncommitted cancellation', async () => {
    const old = start();
    old.wipe.cancel(false);
    expect(old.update).not.toHaveBeenCalled();
    const current = start();
    await completeAnimations();
    await vi.advanceTimersByTimeAsync(3000);
    expect(current.update).toHaveBeenCalledOnce();
    expect(highlights.size).toBe(0);
    expect(document.querySelector('div[data-language-wipe]')).toBeNull();
  });
});

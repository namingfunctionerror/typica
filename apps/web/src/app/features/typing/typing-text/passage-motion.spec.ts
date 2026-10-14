import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PassageMotion } from './passage-motion';

describe('PassageMotion', () => {
  let viewport: HTMLElement;
  let exercise: HTMLElement;
  let motion: PassageMotion;
  let descriptor: PropertyDescriptor | undefined;
  let runs: {
    element: HTMLElement;
    frames: Keyframe[];
    options: KeyframeAnimationOptions;
    animation: Animation;
    resolve: () => void;
  }[];
  beforeEach(() => {
    viewport = document.createElement('div');
    viewport.innerHTML =
      '<div class="exercise" style="font-size:28px"><span id="old" data-testid="old-letter" class="letter correct current caret-target">Old</span><div class="typing-caret positioned" style="visibility:visible;transform:translateX(16px)"></div></div><textarea></textarea>';
    document.body.append(viewport);
    exercise = viewport.querySelector('.exercise')!;
    viewport.getClientRects = () => [{}] as unknown as DOMRectList;
    Object.defineProperty(viewport, 'clientWidth', { value: 800 });
    runs = [];
    descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value: function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
        let resolve = () => {};
        const finished = new Promise<void>((done) => (resolve = done));
        const animation = { id: '', cancel: vi.fn(), finished } as unknown as Animation;
        runs.push({ element: this, frames, options, animation, resolve });
        return animation;
      },
    });
    motion = new PassageMotion();
  });
  afterEach(() => {
    motion.finish();
    viewport.remove();
    if (descriptor) Object.defineProperty(HTMLElement.prototype, 'animate', descriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('copies the outgoing display once, preserving scroll and frozen paint without live selectors', () => {
    exercise.scrollTop = 42;
    const field = viewport.querySelector('textarea');
    motion.capture(viewport, exercise);
    const snapshot = viewport.querySelector<HTMLElement>('.passage-snapshot')!;
    expect(snapshot.inert).toBe(true);
    expect(snapshot.getAttribute('aria-hidden')).toBe('true');
    expect(snapshot.scrollTop).toBe(42);
    expect(
      snapshot.querySelectorAll('.letter,.typing-caret,.current,.caret-target,[id],[data-testid]'),
    ).toHaveLength(0);
    expect(snapshot.querySelector('.snapshot-correct')?.textContent).toBe('Old');
    expect(snapshot.querySelector<HTMLElement>('.snapshot-caret')?.style.transform).toBe(
      'translateX(16px)',
    );
    expect(viewport.querySelector('textarea')).toBe(field);
    expect(viewport.querySelectorAll('.exercise')).toHaveLength(1);
  });

  it('moves the complete old width left before the new width enters from the right and cleans up', async () => {
    motion.capture(viewport, exercise);
    exercise.textContent = 'New';
    motion.play(exercise);
    expect(runs.map((run) => run.animation.id)).toEqual(['passage-out', 'passage-in']);
    expect(runs[0].frames).toEqual([
      { transform: 'translateX(0px)' },
      { transform: 'translateX(-800px)' },
    ]);
    expect(runs[1].frames).toEqual([
      { transform: 'translateX(800px)' },
      { transform: 'translateX(0px)' },
    ]);
    expect(runs[1].options.delay).toBe(runs[0].options.duration);
    runs[0].resolve();
    await Promise.resolve();
    expect(viewport.querySelector('.passage-snapshot')).toBeNull();
    runs[1].resolve();
    await Promise.resolve();
    expect(viewport.hasAttribute('data-passage-motion')).toBe(false);
    expect(runs.every((run) => vi.mocked(run.animation.cancel).mock.calls.length === 1)).toBe(true);
  });

  it('removes prior motion before rapid replacement and can settle while input continues', () => {
    motion.capture(viewport, exercise);
    motion.play(exercise);
    motion.play(exercise); // An unchanged-text restart must not restart a running slide.
    expect(runs).toHaveLength(2);
    motion.capture(viewport, exercise);
    motion.play(exercise);
    expect(viewport.querySelectorAll('.passage-snapshot')).toHaveLength(1);
    expect(
      runs.slice(0, 2).every((run) => vi.mocked(run.animation.cancel).mock.calls.length === 1),
    ).toBe(true);
    motion.finish();
    expect(viewport.querySelectorAll('.passage-snapshot')).toHaveLength(0);
    expect(viewport.hasAttribute('data-passage-motion')).toBe(false);
    expect(exercise.style.transform).toBe('');
    expect(runs.every((run) => vi.mocked(run.animation.cancel).mock.calls.length === 1)).toBe(true);
  });
});

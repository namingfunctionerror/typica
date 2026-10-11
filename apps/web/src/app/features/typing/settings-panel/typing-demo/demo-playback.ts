import { computed, DOCUMENT, effect, inject, signal, type Signal } from '@angular/core';

export interface DemoFrame {
  readonly delay: number;
}

/** One disposable playback clock for settings demonstrations; never changes a typing session. */
export function createDemoPlayback<T extends DemoFrame>(
  frames: Signal<readonly T[]>,
  active: Signal<boolean>,
  stillIndex: (frames: readonly T[]) => number = (items) => items.length - 1,
) {
  const document = inject(DOCUMENT);
  const reducedMotion = signal(false);
  const index = signal(0);
  const frame = computed(() => frames()[Math.min(index(), frames().length - 1)]);
  effect((onCleanup) => {
    const query = document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => reducedMotion.set(query?.matches ?? false);
    update();
    query?.addEventListener('change', update);
    onCleanup(() => query?.removeEventListener('change', update));
  });
  effect((onCleanup) => {
    const items = frames();
    const playing = active();
    const reduced = reducedMotion();
    index.set(playing && reduced ? stillIndex(items) : 0);
    if (!playing || reduced || items.length < 2) return;
    let current = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      index.set(current);
      timer = setTimeout(() => {
        current = (current + 1) % items.length;
        next();
      }, items[current].delay);
    };
    next();
    onCleanup(() => clearTimeout(timer));
  });
  return { frame, reducedMotion: reducedMotion.asReadonly() };
}

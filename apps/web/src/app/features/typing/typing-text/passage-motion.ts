const EXIT_MS = 260;
const ENTER_MS = 340;

/** Keeps the real input and exercise mounted; only the outgoing display is copied. */
export class PassageMotion {
  private snapshot: HTMLElement | null = null;
  private animations: Animation[] = [];
  private viewport: HTMLElement | null = null;
  private version = 0;
  private pending = false;

  capture(viewport: HTMLElement, exercise: HTMLElement): void {
    this.finish();
    if (!viewport.getClientRects().length || typeof exercise.animate !== 'function') return;
    const snapshot = exercise.cloneNode(true) as HTMLElement;
    snapshot.className = 'passage-snapshot';
    snapshot.inert = true;
    snapshot.setAttribute('aria-hidden', 'true');
    snapshot.querySelectorAll('.trailing-cursor').forEach((element) => element.remove());
    const originalCaret = exercise.querySelector<HTMLElement>('.typing-caret');
    const oldCaret = snapshot.querySelector<HTMLElement>('.typing-caret');
    if (originalCaret && oldCaret) {
      oldCaret.className = 'snapshot-caret';
      const paint = getComputedStyle(originalCaret);
      for (const property of [
        'background-color',
        'border-radius',
        'opacity',
        'visibility',
        'width',
        'height',
        'transform',
        'left',
        'top',
        'margin-left',
      ]) {
        oldCaret.style.setProperty(property, paint.getPropertyValue(property));
      }
    }
    snapshot.querySelectorAll('[id], [data-testid]').forEach((element) => {
      element.removeAttribute('id');
      element.removeAttribute('data-testid');
    });
    snapshot.querySelectorAll('.letter').forEach((element) => {
      element.classList.replace('letter', 'snapshot-letter');
      for (const state of ['correct', 'incorrect', 'tab']) {
        if (element.classList.contains(state))
          element.classList.replace(state, 'snapshot-' + state);
      }
      element.classList.remove('current', 'caret-target', 'correction');
    });
    const style = getComputedStyle(exercise);
    for (const property of [
      'font-family',
      'font-size',
      'font-weight',
      'line-height',
      'letter-spacing',
      'word-spacing',
      'color',
      'direction',
    ]) {
      snapshot.style.setProperty(property, style.getPropertyValue(property));
    }
    // Appending before the render preserves its scroll position and reserves no layout space.
    viewport.append(snapshot);
    snapshot.scrollTop = exercise.scrollTop;
    snapshot.scrollLeft = exercise.scrollLeft;
    this.snapshot = snapshot;
    this.viewport = viewport;
    this.pending = true;
  }

  play(exercise: HTMLElement): void {
    const snapshot = this.snapshot;
    const viewport = this.viewport;
    if (!snapshot || !viewport || !this.pending) return;
    this.pending = false;
    const distance = viewport.clientWidth;
    if (!distance || !viewport.getClientRects().length) {
      this.finish();
      return;
    }
    const version = ++this.version;
    viewport.setAttribute('data-passage-motion', '');
    try {
      const outgoing = snapshot.animate(
        [{ transform: 'translateX(0px)' }, { transform: `translateX(${-distance}px)` }],
        { duration: EXIT_MS, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' },
      );
      outgoing.id = 'passage-out';
      this.animations = [outgoing];
      const incoming = exercise.animate(
        [{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0px)' }],
        { duration: ENTER_MS, delay: EXIT_MS, easing: 'cubic-bezier(0, 0, .2, 1)', fill: 'both' },
      );
      incoming.id = 'passage-in';
      this.animations.push(incoming);
      void outgoing.finished.then(
        () => {
          if (version === this.version) snapshot.remove();
        },
        () => {},
      );
      void incoming.finished.then(
        () => {
          if (version === this.version) this.finish();
        },
        () => {},
      );
    } catch {
      this.finish();
    }
  }

  finish(): void {
    this.version++;
    this.pending = false;
    for (const animation of this.animations) animation.cancel();
    this.animations = [];
    this.snapshot?.remove();
    this.snapshot = null;
    this.viewport?.removeAttribute('data-passage-motion');
    this.viewport = null;
  }
}

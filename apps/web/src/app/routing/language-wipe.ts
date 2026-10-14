const HIGHLIGHT = 'typica-language-wipe';
const EXCLUDED = [
  'input',
  'textarea',
  'select',
  'option',
  '[contenteditable]',
  'script',
  'style',
  'svg',
  'canvas',
  'app-brand',
  '.app-version',
  'app-typing-text',
  'app-timed-typing-text',
  'app-keyboard',
  'app-caret-preview',
  'app-metric-demo',
  'app-error-demo',
  'app-animated-time',
  '.email',
  '.font-sample',
  '.interface-languages nav',
  '[role="listbox"]',
  'app-select [lang]',
  'app-language-menu [lang]',
  'app-navigation [aria-hidden="true"]',
  '.sr-only',
  'div[data-language-wipe]',
  '[data-language-wipe-skip]',
].join(',');
const TEXT_STYLES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant',
  'font-feature-settings',
  'font-kerning',
  'letter-spacing',
  'word-spacing',
  'text-transform',
  'text-decoration',
  'color',
  'direction',
];

interface TextLine {
  text: string;
  left: number;
  top: number;
  right: number;
  height: number;
}

/** Text-only visual copies: the live DOM, control values and focus are never replaced. */
export class LanguageWipe {
  private readonly view: (Window & typeof globalThis) | null;
  private highlight: Highlight | undefined;
  private layers: HTMLElement[] = [];
  private animations: Animation[] = [];
  private frame = 0;
  private watchdog = 0;
  private loadingTimer = 0;
  private stopped = false;
  private committed = false;
  private readonly interrupt = (event: Event) => {
    // Closing a language popover can restore scroll before the first snapshot.
    // No overlay exists yet, so capture its settled position instead of aborting.
    if (event.type === 'scroll' && !this.highlight) return;
    this.cancel(true);
  };

  constructor(
    private readonly document: Document,
    private readonly update: () => void,
    private readonly afterRender: (callback: () => void) => void,
    private readonly finished: () => void,
  ) {
    this.view = document.defaultView as (Window & typeof globalThis) | null;
  }

  start(): boolean {
    if (
      !this.view?.Highlight ||
      !this.view.CSS?.highlights ||
      typeof this.view.Element.prototype.animate !== 'function' ||
      typeof this.document.createRange().getClientRects !== 'function'
    )
      return false;
    this.view.addEventListener('resize', this.interrupt);
    this.document.addEventListener('scroll', this.interrupt, true);
    this.document.addEventListener('visibilitychange', this.interrupt);
    // Menus close after their click handler returns. Capture the settled surface.
    this.frame = this.view.requestAnimationFrame(() => {
      if (this.stopped) return;
      try {
        const lines = this.capture();
        if (!lines.length) return this.cancel(true);
        this.document.documentElement.dataset['languageWipe'] = 'out';
        this.animate(lines, false, () => {
          this.commit();
          this.afterRender(() => {
            if (this.stopped) return;
            try {
              const next = this.capture();
              next.forEach((line) => (line.style.clipPath = 'inset(0 100% 0 0)'));
              this.document.documentElement.dataset['languageWipe'] = 'loading';
              this.loadingTimer = this.view!.setTimeout(() => {
                if (this.stopped) return;
                this.document.documentElement.dataset['languageWipe'] = 'in';
                this.animate(next, true, () => this.cancel(false));
              }, 700);
            } catch {
              this.cancel(true);
            }
          });
        });
      } catch {
        this.cancel(true);
      }
    });
    // Rendering or browser animation failures must never leave invisible text.
    this.watchdog = this.view.setTimeout(() => this.cancel(true), 3000);
    return true;
  }

  cancel(commit: boolean): void {
    if (this.stopped) return;
    this.stopped = true;
    if (commit) this.commit();
    this.view?.cancelAnimationFrame(this.frame);
    this.view?.clearTimeout(this.watchdog);
    this.view?.clearTimeout(this.loadingTimer);
    this.view?.removeEventListener('resize', this.interrupt);
    this.document.removeEventListener('scroll', this.interrupt, true);
    this.document.removeEventListener('visibilitychange', this.interrupt);
    this.animations.forEach((animation) => animation.cancel());
    this.layers.forEach((layer) => layer.remove());
    const registry = this.view?.CSS?.highlights;
    if (registry && registry.get(HIGHLIGHT) === this.highlight) {
      registry.delete(HIGHLIGHT);
      delete this.document.documentElement.dataset['languageWipe'];
    }
    this.finished();
  }

  private commit(): void {
    if (this.committed) return;
    this.committed = true;
    this.update();
  }

  private animate(lines: HTMLElement[], reveal: boolean, complete: () => void): void {
    if (!lines.length) return complete();
    const visible = 'inset(0 0% 0 0)';
    const erased = 'inset(0 100% 0 0)';
    const startTime = this.document.timeline.currentTime;
    this.animations = lines.map((line) => {
      const animation = line.animate(
        [{ clipPath: reveal ? erased : visible }, { clipPath: reveal ? visible : erased }],
        {
          duration: reveal ? 850 : 185,
          easing: reveal ? 'linear' : 'cubic-bezier(0.65,0,0.35,1)',
          fill: 'both',
        },
      );
      if (typeof startTime === 'number') animation.startTime = startTime;
      return animation;
    });
    void Promise.all(this.animations.map((animation) => animation.finished)).then(
      () => {
        if (!this.stopped) complete();
      },
      () => {
        if (!this.stopped) this.cancel(true);
      },
    );
  }

  private capture(): HTMLElement[] {
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
    this.layers.forEach((layer) => layer.remove());
    this.layers = [];
    const ranges: Range[] = [];
    const copies: HTMLElement[] = [];
    const hosts = new Map<Element, HTMLElement>();
    const root = this.document.querySelector('app-root') ?? this.document.body;
    const walker = this.document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      const parent = text.parentElement;
      if (!parent || parent.closest(EXCLUDED) || !/\p{L}/u.test(text.data)) continue;
      const style = this.view!.getComputedStyle(parent);
      if (
        style.visibility !== 'visible' ||
        style.clipPath === 'inset(50%)' ||
        !parent.getClientRects().length
      )
        continue;
      const topLayer = parent.closest('dialog[open], [popover]:popover-open');
      const host = topLayer ?? this.document.body;
      const bounds = topLayer?.getBoundingClientRect();
      const lines = this.lines(text, bounds);
      if (!lines.length) continue;
      const range = this.document.createRange();
      range.selectNodeContents(text);
      ranges.push(range);
      let layer = hosts.get(host);
      if (!layer) {
        layer = this.document.createElement('div');
        layer.dataset['languageWipe'] = '';
        layer.setAttribute('aria-hidden', 'true');
        if (bounds)
          layer.style.clipPath = `inset(${Math.max(0, bounds.top)}px ${Math.max(0, this.view!.innerWidth - bounds.right)}px ${Math.max(0, this.view!.innerHeight - bounds.bottom)}px ${Math.max(0, bounds.left)}px)`;
        host.append(layer);
        hosts.set(host, layer);
        this.layers.push(layer);
      }
      let opacity = 1;
      for (
        let ancestor: Element | null = parent;
        ancestor && ancestor !== host;
        ancestor = ancestor.parentElement
      )
        opacity *= Number(this.view!.getComputedStyle(ancestor).opacity);
      for (const line of lines) {
        const copy = this.document.createElement('span');
        copy.textContent = line.text;
        for (const property of TEXT_STYLES)
          copy.style.setProperty(property, style.getPropertyValue(property));
        Object.assign(copy.style, {
          left: `${line.left}px`,
          top: `${line.top}px`,
          height: `${line.height}px`,
          lineHeight: `${line.height}px`,
          opacity: String(opacity),
        });
        layer.append(copy);
        // Font ascent/descent differs from the line box. Align actual text bounds.
        const measured = this.document.createRange();
        measured.selectNodeContents(copy);
        const rendered = measured.getBoundingClientRect();
        copy.style.top = `${line.top + (line.top - rendered.top)}px`;
        copy.style.left = `${line.left + (line.left - rendered.left)}px`;
        copies.push(copy);
      }
    }
    this.highlight = new this.view!.Highlight(...ranges);
    this.view!.CSS.highlights.set(HIGHLIGHT, this.highlight);
    return copies;
  }

  private lines(text: Text, bounds?: DOMRect): TextLine[] {
    const lines: TextLine[] = [];
    const range = this.document.createRange();
    let offset = 0;
    for (const character of text.data) {
      range.setStart(text, offset);
      offset += character.length;
      range.setEnd(text, offset);
      const rect = range.getBoundingClientRect();
      if (
        !rect.width ||
        !rect.height ||
        rect.bottom <= Math.max(0, bounds?.top ?? 0) ||
        rect.top >= Math.min(this.view!.innerHeight, bounds?.bottom ?? Infinity) ||
        rect.right <= Math.max(0, bounds?.left ?? 0) ||
        rect.left >= Math.min(this.view!.innerWidth, bounds?.right ?? Infinity)
      )
        continue;
      const previous = lines.at(-1);
      if (previous && Math.abs(previous.top - rect.top) < 1) {
        previous.text += /\s/u.test(character) ? ' ' : character;
        previous.left = Math.min(previous.left, rect.left);
        previous.right = Math.max(previous.right, rect.right);
      } else
        lines.push({
          text: /\s/u.test(character) ? ' ' : character,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          height: rect.height,
        });
    }
    return lines;
  }
}

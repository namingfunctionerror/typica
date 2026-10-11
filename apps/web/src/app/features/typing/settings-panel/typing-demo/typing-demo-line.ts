import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import type { CaretStyle } from '../../../../state/app-settings.store';
import { charactersMatch, segmentText } from '../../domain/text';

@Component({
  selector: 'app-typing-demo-line',
  template: `
    <div #line class="demo-text" aria-hidden="true">
      @for (character of characters(); track $index) {
        <span
          class="demo-letter"
          [class.correct]="character.state === 'correct'"
          [class.incorrect]="character.state === 'incorrect'"
          [attr.data-caret-target]="$index === caretIndex() ? '' : null"
          >{{ character.text }}</span
        >
      }
      <span
        class="demo-letter trailing-cursor"
        [attr.data-caret-target]="caretIndex() === characters().length ? '' : null"
        >&nbsp;</span
      >
      @if (showCaret()) {
        <span
          #caret
          class="caret"
          [class.line]="caretStyle() === 'line'"
          [class.block]="caretStyle() === 'block'"
          [class.correction]="requiresCorrection()"
        ></span>
      }
    </div>
  `,
  styleUrl: './typing-demo-line.scss',
})
export class TypingDemoLine {
  readonly target = input.required<string>();
  readonly text = input('');
  readonly showCaret = input(true);
  readonly caretStyle = input<CaretStyle>('line');
  readonly stopOnError = input(true);
  private readonly entered = computed(() => segmentText(this.text()));
  protected readonly inputLength = computed(() => this.entered().length);
  protected readonly characters = computed(() =>
    segmentText(this.target()).map((text, index) => ({
      text: this.entered()[index] ?? text,
      state:
        index >= this.inputLength()
          ? 'pending'
          : charactersMatch(this.entered()[index], text)
            ? 'correct'
            : 'incorrect',
    })),
  );
  private readonly firstError = computed(() =>
    this.characters().findIndex((character) => character.state === 'incorrect'),
  );
  protected readonly requiresCorrection = computed(
    () => this.stopOnError() && this.firstError() >= 0,
  );
  protected readonly caretIndex = computed(() =>
    this.caretStyle() !== 'line' && this.requiresCorrection()
      ? this.firstError()
      : Math.min(this.inputLength(), this.characters().length),
  );
  private readonly line = viewChild.required<ElementRef<HTMLElement>>('line');
  private readonly caret = viewChild<ElementRef<HTMLElement>>('caret');
  private readonly document = inject(DOCUMENT);
  private caretFrame: number | undefined;
  private previousTarget: string | undefined;

  constructor() {
    afterRenderEffect(() => {
      this.target();
      this.text();
      this.caretStyle();
      this.showCaret();
      this.stopOnError();
      this.positionCaret();
    });
    afterRenderEffect((onCleanup) => {
      const container = this.line().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.positionCaret());
      observer.observe(container);
      onCleanup(() => observer.disconnect());
    });
    afterRenderEffect((onCleanup) => {
      const fonts = this.document.fonts;
      if (!fonts) return;
      const update = () => this.positionCaret();
      fonts.addEventListener('loadingdone', update);
      onCleanup(() => fonts.removeEventListener('loadingdone', update));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.caretFrame !== undefined) cancelAnimationFrame(this.caretFrame);
    });
  }

  private positionCaret(): void {
    const caret = this.caret()?.nativeElement;
    const container = this.line().nativeElement;
    const cursor = container.querySelector<HTMLElement>('[data-caret-target]');
    if (!caret || !cursor) return;
    const glyph = cursor.getClientRects()[0];
    if (!glyph) return;
    const bounds = container.getBoundingClientRect();
    const style = this.caretStyle();
    const height = glyph.height;
    if (this.target() !== this.previousTarget) {
      caret.classList.remove('positioned');
      this.previousTarget = this.target();
    }
    const x = glyph.left - bounds.left;
    const y = glyph.top - bounds.top + (style === 'underline' ? height - 2 : 0);
    caret.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    caret.style.width = `${style === 'line' ? 2 : glyph.width}px`;
    caret.style.height = `${style === 'underline' ? 2 : height}px`;
    caret.style.visibility = 'visible';
    if (!caret.classList.contains('positioned') && this.caretFrame === undefined) {
      // Match the practice caret: place the first frame, then glide between glyphs.
      this.caretFrame = requestAnimationFrame(() => {
        caret.classList.add('positioned');
        this.caretFrame = undefined;
      });
    }
  }
}

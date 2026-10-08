import {
  afterRenderEffect,
  Component,
  DestroyRef,
  ElementRef,
  DOCUMENT,
  inject,
  viewChild,
} from '@angular/core';
import { TypingSessionStore } from '../typing-session.store';
import { charactersMatch, segmentText } from '../domain/text';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';

@Component({
  selector: 'app-typing-text',
  imports: [TranslatePipe],
  templateUrl: './typing-text.html',
  styleUrl: './typing-text.scss',
  host: { '(document:keydown)': 'startFromKeyboard($event)' },
})
export class TypingText {
  private readonly trainer = inject(TypingSessionStore);
  protected readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  protected readonly textLanguage = this.settings.textLanguage;
  readonly session = this.trainer.session;
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private composing = false;
  private scrollFrame: number | undefined;
  private scrollTarget: number | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelScroll());

    afterRenderEffect(() => {
      this.settings.fontSize();
      this.scrollCursorIntoView();
    });

    afterRenderEffect((onCleanup) => {
      const container = this.text().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.scrollCursorIntoView());
      observer.observe(container);
      onCleanup(() => observer.disconnect());
    });
  }

  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
    this.syncField();
  }

  protected startFromKeyboard(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      this.composing ||
      !['ready', 'paused'].includes(this.session().status)
    )
      return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest('input, textarea, select, [contenteditable], [role="combobox"]') ||
      (target?.closest('button, a') && [' ', 'Enter'].includes(event.key)) ||
      this.document.querySelector('dialog[open], [popover]:popover-open:not([role="tooltip"])')
    )
      return;
    if (event.key === 'Backspace' && this.session().status === 'paused') {
      event.preventDefault();
      this.trainer.erase();
      this.focus();
      return;
    }
    const expected = this.session().characters[this.session().input.length];
    const character =
      event.key === 'Enter' ? '\n' : event.key === ' ' && expected === '\t' ? '\t' : event.key;
    if (segmentText(character).length !== 1 || !expected || !charactersMatch(character, expected))
      return;
    event.preventDefault();
    this.focus();
    this.commit(character);
  }

  protected resume(): void {
    this.trainer.resume();
    this.focus();
  }

  protected inputBlocked(): boolean {
    return this.session().status === 'finished';
  }

  isCorrect(index: number): boolean {
    const session = this.session();
    return charactersMatch(session.input[index], session.characters[index]);
  }

  display(character: string): string {
    if (character === '\n') return '↵\n';
    if (character === '\t') return '⇥';
    return character;
  }

  beforeInput(event: Event): void {
    const inputEvent = event as InputEvent;
    if (this.inputBlocked()) {
      event.preventDefault();
      this.syncField();
      return;
    }
    if (this.composing || inputEvent.isComposing) return;
    if (inputEvent.inputType === 'deleteContentBackward') {
      event.preventDefault();
      this.trainer.erase();
      this.syncField();
    } else if (
      inputEvent.inputType === 'insertLineBreak' ||
      inputEvent.inputType === 'insertParagraph'
    ) {
      event.preventDefault();
      this.commit('\n');
    } else if (!['insertText', 'insertCompositionText'].includes(inputEvent.inputType))
      event.preventDefault();
  }

  input(event: Event): void {
    if (this.composing || (event as InputEvent).isComposing) return;
    this.commitField();
  }

  compositionStart(): void {
    if (this.inputBlocked()) return;
    this.moveCaretToEnd();
    this.composing = true;
  }
  compositionEnd(): void {
    this.composing = false;
    this.commitField();
  }

  scrollText(event: WheelEvent): void {
    this.cancelScroll();
    const container = this.text().nativeElement;
    const previous = container.scrollTop;
    container.scrollTop += event.deltaY;
    if (container.scrollTop !== previous) event.preventDefault();
  }

  keepAtEnd(event: KeyboardEvent): void {
    if (event.isComposing || this.composing || event.key === 'Tab') return;
    if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) &&
      !event.metaKey &&
      !event.ctrlKey
    )
      event.preventDefault();
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) this.moveCaretToEnd();
  }

  private scrollCursorIntoView(): void {
    const session = this.session();
    const container = this.text().nativeElement;
    if (session.status === 'ready') {
      this.cancelScroll();
      container.scrollTop = 0;
      return;
    }

    const cursor = container.querySelector<HTMLElement>('.current') ?? container.lastElementChild;
    if (!cursor) return;
    const cursorRect = cursor.getBoundingClientRect();
    const top = cursorRect.top - container.getBoundingClientRect().top + container.scrollTop;
    const lineHeight = Number.parseFloat(getComputedStyle(container).lineHeight);
    const height = Math.max(cursorRect.height, Number.isFinite(lineHeight) ? lineHeight : 0);

    // A correction can move the cursor behind a pending scroll destination.
    if (
      this.scrollTarget !== undefined &&
      (top < this.scrollTarget || top + height > this.scrollTarget + container.clientHeight)
    )
      this.cancelScroll();

    if (top < container.scrollTop || top + height > container.scrollTop + container.clientHeight) {
      const target = Math.max(
        0,
        Math.min(
          top - (container.clientHeight - height) / 2,
          container.scrollHeight - container.clientHeight,
        ),
      );
      this.animateScroll(container, target);
    }
  }

  private animateScroll(container: HTMLElement, target: number): void {
    if (this.scrollTarget === target) return;
    this.cancelScroll();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      container.scrollTop = target;
      return;
    }

    const start = container.scrollTop;
    const startedAt = performance.now();
    this.scrollTarget = target;
    const step = (now: number): void => {
      const progress = Math.min(1, (now - startedAt) / 180);
      container.scrollTop = start + (target - start) * (1 - (1 - progress) ** 3);
      if (progress < 1) this.scrollFrame = requestAnimationFrame(step);
      else {
        this.scrollFrame = undefined;
        this.scrollTarget = undefined;
      }
    };
    this.scrollFrame = requestAnimationFrame(step);
  }

  private cancelScroll(): void {
    if (this.scrollFrame !== undefined) cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = undefined;
    this.scrollTarget = undefined;
  }

  private commitField(): void {
    if (this.inputBlocked()) {
      this.syncField();
      return;
    }
    const before = this.session().input.join('');
    const after = this.field().nativeElement.value;
    if (after.startsWith(before)) this.commit(after.slice(before.length));
    else this.syncField();
  }

  private commit(value: string): void {
    if (this.inputBlocked()) {
      this.syncField();
      return;
    }
    // A space enters an expected tab; Tab itself remains keyboard navigation.
    if (value === ' ' && this.session().characters[this.session().input.length] === '\t')
      value = '\t';
    if (value) this.trainer.type(value);
    this.syncField();
  }

  private syncField(): void {
    const field = this.field().nativeElement;
    // Applying a new exercise focuses before Angular updates the previous readonly binding.
    field.readOnly = this.inputBlocked();
    field.value = this.session().input.join('');
    this.moveCaretToEnd();
  }

  private moveCaretToEnd(): void {
    const field = this.field().nativeElement;
    field.setSelectionRange(field.value.length, field.value.length);
  }
}

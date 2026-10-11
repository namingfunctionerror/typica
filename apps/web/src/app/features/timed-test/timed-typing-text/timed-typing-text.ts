import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { detectKeyboardPlatform } from '../../../state/keyboard-platform';
import { practiceFontFamily } from '../../../state/practice-fonts';
import { charactersMatch, segmentText } from '../../typing/domain/text';
import { TimedTestStore } from '../timed-test.store';

interface DisplayWord {
  start: number;
  characters: readonly string[];
  hasSpace: boolean;
}

@Component({
  selector: 'app-timed-typing-text',
  imports: [TranslatePipe],
  templateUrl: './timed-typing-text.html',
  styleUrls: ['../../typing/typing-text/typing-text.scss', './timed-typing-text.scss'],
  host: { '(document:keydown)': 'startFromKeyboard($event)' },
})
export class TimedTypingText {
  protected readonly trainer = inject(TimedTestStore);
  protected readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  protected readonly fontFamily = computed(() => practiceFontFamily(this.settings.fontFamily()));
  protected readonly words = computed<readonly DisplayWord[]>(() => {
    const characters = this.trainer.characters();
    const revealThrough = this.trainer.cursorIndex() + 180;
    const words: DisplayWord[] = [];
    let start = 0;
    for (let index = 0; index < characters.length; index++) {
      if (characters[index] !== ' ') continue;
      words.push({ start, characters: characters.slice(start, index), hasSpace: true });
      start = index + 1;
      if (words.length >= 40 && start >= revealThrough) return words;
    }
    if (start < characters.length) {
      words.push({ start, characters: characters.slice(start), hasSpace: false });
    }
    return words;
  });
  protected readonly visibleText = computed(() =>
    this.words()
      .map((word) => word.characters.join('') + (word.hasSpace ? ' ' : ''))
      .join(''),
  );
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private readonly caret = viewChild.required<ElementRef<HTMLElement>>('caret');
  private composing = false;
  private scrollFrame: number | undefined;
  private scrollTarget: number | undefined;
  private caretFrame: number | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancelScroll();
      if (this.caretFrame !== undefined) cancelAnimationFrame(this.caretFrame);
    });

    afterRenderEffect(() => {
      this.trainer.input();
      this.trainer.extraInput();
      this.trainer.status();
      this.trainer.inputBlocked();
      if (!this.composing || this.inputBlocked()) this.syncField();
    });

    afterRenderEffect(() => {
      this.trainer.characters();
      this.trainer.cursorIndex();
      this.trainer.extraInput();
      this.settings.fontSize();
      this.settings.fontFamily();
      this.settings.caretStyle();
      this.scrollCursorIntoView();
    });

    afterRenderEffect((onCleanup) => {
      const container = this.text().nativeElement;
      const fonts = this.document.fonts;
      if (!fonts) return;
      let active = true;
      void fonts
        .load(`${this.settings.fontSize()}px ${this.fontFamily()}`, 'AaБбЁёáãçèéñöüßœ')
        .then(
          () => {
            if (active && container.isConnected) this.scrollCursorIntoView();
          },
          () => {
            // Continue with the fallback font if the selected font is unavailable.
          },
        );
      onCleanup(() => {
        active = false;
      });
    });

    afterRenderEffect((onCleanup) => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.scrollCursorIntoView());
      observer.observe(this.text().nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }

  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
    this.syncField();
  }

  protected startFromKeyboard(event: KeyboardEvent): void {
    if (
      this.inputBlocked() ||
      this.field().nativeElement.closest('[inert]') ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      this.composing ||
      event.metaKey ||
      (event.ctrlKey && !event.getModifierState('AltGraph')) ||
      (event.altKey &&
        !event.getModifierState('AltGraph') &&
        (detectKeyboardPlatform(this.document.defaultView?.navigator) !== 'mac' ||
          /^[a-z0-9 ]$/i.test(event.key)))
    )
      return;

    const target = event.target as Element | null;
    if (
      target?.closest?.(
        'input, textarea, select, button, a, [contenteditable], [role="combobox"], [role="button"], [role="slider"], [role="switch"], [role="tab"]',
      ) ||
      this.document.querySelector('dialog[open], [popover]:popover-open:not([role="tooltip"])')
    )
      return;

    if (event.key === 'Dead') {
      this.focus();
      return;
    }
    if (segmentText(event.key).length !== 1) return;
    event.preventDefault();
    this.focus();
    this.commit(event.key);
  }

  protected inputBlocked(): boolean {
    return this.trainer.inputBlocked();
  }

  protected isCorrect(index: number): boolean {
    return charactersMatch(this.trainer.input()[index], this.trainer.characters()[index]);
  }

  protected beforeInput(event: Event): void {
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
      !['insertText', 'insertCompositionText', 'insertFromComposition'].includes(
        inputEvent.inputType,
      )
    ) {
      event.preventDefault();
    }
  }

  protected input(event: Event): void {
    const inputEvent = event as InputEvent;
    if (this.composing || inputEvent.isComposing) return;
    if (
      inputEvent.inputType &&
      !['insertText', 'insertCompositionText', 'insertFromComposition'].includes(
        inputEvent.inputType,
      )
    ) {
      this.syncField();
      return;
    }
    this.commitField();
  }

  protected compositionStart(): void {
    if (this.inputBlocked()) return;
    this.moveCaretToEnd();
    this.composing = true;
  }

  protected compositionEnd(): void {
    this.composing = false;
    this.commitField();
  }

  protected keepAtEnd(event: KeyboardEvent): void {
    if (event.isComposing || this.composing || event.key === 'Tab') return;
    if (
      [
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
        'PageUp',
        'PageDown',
        'Enter',
      ].includes(event.key)
    )
      event.preventDefault();
    if (
      segmentText(event.key).length === 1 &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState('AltGraph'))
    )
      this.moveCaretToEnd();
  }

  protected scrollText(event: WheelEvent): void {
    this.cancelScroll();
    const container = this.text().nativeElement;
    const previous = container.scrollTop;
    container.scrollTop += event.deltaY;
    if (container.scrollTop !== previous) event.preventDefault();
  }

  private scrollCursorIntoView(): void {
    const container = this.text().nativeElement;
    this.positionCaret();
    if (this.trainer.status() === 'ready') {
      this.cancelScroll();
      container.scrollTop = 0;
      return;
    }
    const cursor = container.querySelector<HTMLElement>('.current');
    if (!cursor) return;
    const cursorRect = cursor.getBoundingClientRect();
    const top = cursorRect.top - container.getBoundingClientRect().top + container.scrollTop;
    const lineHeight = Number.parseFloat(getComputedStyle(container).lineHeight);
    const height = Math.max(cursorRect.height, Number.isFinite(lineHeight) ? lineHeight : 0);
    if (
      this.scrollTarget !== undefined &&
      (top < this.scrollTarget || top + height > this.scrollTarget + container.clientHeight)
    )
      this.cancelScroll();
    if (top < container.scrollTop || top + height > container.scrollTop + container.clientHeight) {
      this.animateScroll(
        container,
        Math.max(
          0,
          Math.min(
            top - (container.clientHeight - height) / 2,
            container.scrollHeight - container.clientHeight,
          ),
        ),
      );
    }
  }

  private positionCaret(): void {
    const container = this.text().nativeElement;
    const caret = this.caret().nativeElement;
    const cursor = container.querySelector<HTMLElement>('.current');
    if (!cursor || this.inputBlocked()) {
      caret.style.visibility = 'hidden';
      return;
    }
    const glyph = cursor.getClientRects()[0];
    if (!glyph) return;
    const bounds = container.getBoundingClientRect();
    const style = this.settings.caretStyle();
    const fontSize = this.settings.fontSize();
    const x = glyph.left - bounds.left + container.scrollLeft;
    const y = glyph.top - bounds.top + container.scrollTop;
    const width = Math.max(glyph.width, fontSize * 0.35);
    const height = glyph.height || fontSize * 1.2;
    if (this.trainer.status() === 'ready') caret.classList.remove('positioned');
    caret.style.visibility = 'visible';
    caret.style.transform = `translate3d(${x}px, ${y + (style === 'underline' ? height - 2 : 0)}px, 0)`;
    caret.style.width = `${style === 'line' ? 2 : width}px`;
    caret.style.height = `${style === 'underline' ? 2 : height}px`;
    if (!caret.classList.contains('positioned') && this.caretFrame === undefined) {
      this.caretFrame = requestAnimationFrame(() => {
        caret.classList.add('positioned');
        this.caretFrame = undefined;
      });
    }
  }

  private animateScroll(container: HTMLElement, target: number): void {
    if (this.scrollTarget === target) return;
    this.cancelScroll();
    if (this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      container.scrollTop = target;
      return;
    }
    const start = container.scrollTop;
    const startedAt = performance.now();
    this.scrollTarget = target;
    const step = (now: number): void => {
      const progress = Math.min(1, (now - startedAt) / 260);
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
    const before = this.trainer.input().join('');
    const after = this.field().nativeElement.value;
    if (after.startsWith(before)) this.commit(after.slice(before.length));
    else this.syncField();
  }

  private commit(value: string): void {
    if (!this.inputBlocked() && value) this.trainer.type(value);
    this.syncField();
  }

  private syncField(): void {
    const field = this.field().nativeElement;
    field.readOnly = this.inputBlocked();
    // Skipping the rest of a word can create several store entries from one space.
    field.value = this.trainer.input().join('');
    this.moveCaretToEnd();
  }

  private moveCaretToEnd(): void {
    const field = this.field().nativeElement;
    field.setSelectionRange(field.value.length, field.value.length);
  }
}

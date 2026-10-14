import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  untracked,
  DestroyRef,
  ElementRef,
  DOCUMENT,
  inject,
  viewChild,
} from '@angular/core';
import { PassageMotion } from './passage-motion';
import { TypingSessionStore } from '../typing-session.store';
import { charactersMatch, segmentText } from '../domain/text';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { practiceFontFamily } from '../../../state/practice-fonts';
import { detectKeyboardPlatform } from '../../../state/keyboard-platform';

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
  protected readonly fontFamily = computed(() => practiceFontFamily(this.settings.fontFamily()));
  private readonly document = inject(DOCUMENT);
  protected readonly textLanguage = this.settings.textLanguage;
  readonly session = this.trainer.session;
  protected readonly cursorIndex = this.trainer.cursorIndex;
  // A line marks the insertion point even while input is waiting for correction.
  // Block and underline carets continue highlighting the character to correct.
  protected readonly caretIndex = computed(() =>
    this.settings.caretStyle() === 'line' ? this.session().input.length : this.cursorIndex(),
  );
  protected readonly requiresCorrection = this.trainer.requiresCorrection;
  protected readonly layoutMismatch = this.trainer.layoutMismatch;
  protected readonly mismatchLanguageName = computed(() => {
    const language = this.layoutMismatch();
    return language
      ? new Intl.DisplayNames([this.settings.language()], { type: 'language' }).of(language)
      : '';
  });
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly passageCharacters = computed(() => this.session().characters);
  private readonly passageMotion = new PassageMotion();
  private previousPassage: string | undefined;
  private readonly reducedMotion = this.document.defaultView?.matchMedia(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly caret = viewChild.required<ElementRef<HTMLElement>>('caret');
  private composing = false;
  private scrollFrame: number | undefined;
  private scrollTarget: number | undefined;
  private caretFrame: number | undefined;
  private caretCharacters: readonly string[] | undefined;

  constructor() {
    const stopMotion = () => this.passageMotion.finish();
    const preferenceChanged = () => {
      if (this.reducedMotion?.matches) stopMotion();
    };
    this.reducedMotion?.addEventListener('change', preferenceChanged);
    this.document.defaultView?.addEventListener('resize', stopMotion);

    // Component effects run before this view updates. The computed array reference
    // stays unchanged for ordinary input, so no passage is cloned on keystrokes.
    effect(() => {
      const characters = this.passageCharacters();
      untracked(() => {
        const passage = characters.join('');
        const previous = this.previousPassage;
        this.previousPassage = passage;
        if (previous === undefined || previous === passage) return;
        this.cancelScroll();
        if (!this.settings.pageTransitions() || this.reducedMotion?.matches) {
          stopMotion();
          return;
        }
        this.passageMotion.capture(this.viewport().nativeElement, this.text().nativeElement);
      });
    });
    effect(() => {
      this.settings.pageTransitions();
      this.settings.fontSize();
      this.settings.fontFamily();
      untracked(stopMotion);
    });
    inject(DestroyRef).onDestroy(() => {
      this.cancelScroll();
      stopMotion();
      this.reducedMotion?.removeEventListener('change', preferenceChanged);
      this.document.defaultView?.removeEventListener('resize', stopMotion);
      if (this.caretFrame !== undefined) cancelAnimationFrame(this.caretFrame);
    });

    afterRenderEffect(() => {
      this.settings.fontSize();
      this.settings.fontFamily();
      this.settings.caretStyle();
      this.scrollCursorIntoView();
    });

    afterRenderEffect(() => {
      this.passageCharacters();
      untracked(() => this.passageMotion.play(this.text().nativeElement));
    });

    afterRenderEffect((onCleanup) => {
      const container = this.text().nativeElement;
      const fonts = this.document.fonts;
      if (!fonts) return;
      let active = true;
      // Both subsets may be needed by a mixed-language exercise. Recheck wrapping
      // once the selected face replaces its fallback, without resetting the session.
      const family = this.fontFamily();
      const size = this.settings.fontSize();
      void fonts.load(`${size}px ${family}`, 'AaБбЁёáãçèéñöüßœ').then(
        () => {
          if (active && container.isConnected) this.scrollCursorIntoView();
        },
        () => {
          // The fallback remains usable when a font cannot be loaded.
        },
      );
      onCleanup(() => {
        active = false;
      });
    });

    afterRenderEffect((onCleanup) => {
      const container = this.text().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      let width = container.clientWidth;
      let height = container.clientHeight;
      const observer = new ResizeObserver(() => {
        if (width !== container.clientWidth || height !== container.clientHeight) {
          this.passageMotion.finish();
          width = container.clientWidth;
          height = container.clientHeight;
        }
        this.scrollCursorIntoView();
      });
      observer.observe(container);
      onCleanup(() => observer.disconnect());
    });
  }

  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
    this.syncField();
  }

  protected startFromKeyboard(event: KeyboardEvent): void {
    if (this.field().nativeElement.closest('[inert]')) return;
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.metaKey ||
      (event.ctrlKey && !event.getModifierState('AltGraph')) ||
      (event.altKey &&
        !event.getModifierState('AltGraph') &&
        (detectKeyboardPlatform(this.document.defaultView?.navigator) !== 'mac' ||
          /^[a-z0-9 ]$/i.test(event.key))) ||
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
    if (event.key === 'Dead') {
      // The first accent key must reach the textarea so the browser can compose
      // the character, even when practice starts from a non-editable control.
      this.focus();
      return;
    }
    if (event.key === 'Backspace' && this.session().status === 'paused') {
      event.preventDefault();
      this.trainer.erase();
      this.focus();
      return;
    }
    const expected = this.trainer.expectedCharacter();
    const character =
      event.key === 'Enter' ? '\n' : event.key === ' ' && expected === '\t' ? '\t' : event.key;
    if (
      segmentText(character).length !== 1 ||
      !expected ||
      (!this.layoutMismatch() &&
        !charactersMatch(character, expected) &&
        !this.trainer.isWrongLayout(character))
    )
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
    this.passageMotion.finish();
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
    } else if (
      !['insertText', 'insertCompositionText', 'insertFromComposition'].includes(
        inputEvent.inputType,
      )
    )
      event.preventDefault();
  }

  input(event: Event): void {
    if (this.composing || (event as InputEvent).isComposing) return;
    this.commitField();
  }

  compositionStart(): void {
    this.passageMotion.finish();
    if (this.inputBlocked()) return;
    this.moveCaretToEnd();
    this.composing = true;
  }
  compositionEnd(): void {
    this.composing = false;
    this.commitField();
  }

  scrollText(event: WheelEvent): void {
    this.passageMotion.finish();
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
    if (
      segmentText(event.key).length === 1 &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState('AltGraph'))
    )
      this.moveCaretToEnd();
  }

  private scrollCursorIntoView(): void {
    const session = this.session();
    const container = this.text().nativeElement;
    this.positionCaret();
    if (session.status === 'ready') {
      this.cancelScroll();
      container.scrollTop = 0;
      return;
    }

    const cursor = container.querySelector<HTMLElement>('.caret-target');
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

  private positionCaret(): void {
    const container = this.text().nativeElement;
    const caret = this.caret().nativeElement;
    const cursor = container.querySelector<HTMLElement>('.caret-target');
    if (!cursor) {
      caret.style.visibility = 'hidden';
      return;
    }

    // Use the first fragment: a newline's bounding box can span two rows.
    const glyph = cursor.getClientRects()[0];
    if (!glyph) return;
    const bounds = container.getBoundingClientRect();
    const style = this.settings.caretStyle();
    const fontSize = this.settings.fontSize();
    const x = glyph.left - bounds.left + container.scrollLeft;
    const y = glyph.top - bounds.top + container.scrollTop;
    const width = Math.max(glyph.width, fontSize * 0.35);
    const height = glyph.height || fontSize * 1.2;
    const characters = this.session().characters;
    if (characters !== this.caretCharacters) {
      caret.classList.remove('positioned');
      this.caretCharacters = characters;
    }
    caret.style.visibility = 'visible';
    caret.style.transform = `translate3d(${x}px, ${y + (style === 'underline' ? height - 2 : 0)}px, 0)`;
    caret.style.width = `${style === 'line' ? 2 : width}px`;
    caret.style.height = `${style === 'underline' ? 2 : height}px`;
    if (!caret.classList.contains('positioned') && this.caretFrame === undefined) {
      // The first position and a new passage should not fly in from the origin.
      this.caretFrame = requestAnimationFrame(() => {
        caret.classList.add('positioned');
        this.caretFrame = undefined;
      });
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
    const before = this.session().input.join('');
    const after = this.field().nativeElement.value;
    if (after.startsWith(before)) this.commit(after.slice(before.length));
    else this.syncField();
  }

  private commit(value: string): void {
    this.passageMotion.finish();
    if (this.inputBlocked()) {
      this.syncField();
      return;
    }
    // A space enters an expected tab; Tab itself remains keyboard navigation.
    if (value === ' ' && this.trainer.expectedCharacter() === '\t') value = '\t';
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

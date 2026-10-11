import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { KeyboardLayoutStore } from '../../../state/keyboard-layout.store';
import { Keyboard } from '../../../shared/keyboard/keyboard';
import { keySequenceForCharacter } from '../../../shared/keyboard/keyboard-layout';
import { Popover } from '../../../shared/popover/popover';
import { PullTab, type TabDragEvent } from '../../../shared/pull-tab/pull-tab';
import { KeyboardOptions } from '../keyboard-options/keyboard-options';
import { TypingSessionStore } from '../typing-session.store';
import { charactersMatch, segmentText } from '../domain/text';

let nextDrawerId = 0;
const NUMPAD_RATIO = 266 / 810;
const clamp = (value: number, maximum = 1) => Math.max(0, Math.min(maximum, value));

@Component({
  selector: 'app-keyboard-drawer',
  imports: [Keyboard, PullTab, Popover, KeyboardOptions, TranslatePipe],
  templateUrl: './keyboard-drawer.html',
  styleUrl: './keyboard-drawer.scss',
  host: {
    '(document:keyup)': 'releaseKey($event)',
    '(document:focusin)': 'onFocusChange($event)',
    '(document:visibilitychange)': 'resetInteraction()',
    '(window:blur)': 'resetInteraction()',
  },
})
export class KeyboardDrawer {
  protected readonly settings = inject(AppSettingsStore);
  protected readonly layout = inject(KeyboardLayoutStore);
  private readonly trainer = inject(TypingSessionStore);
  private readonly document = inject(DOCUMENT);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly mainBody = viewChild.required<ElementRef<HTMLElement>>('mainBody');
  private readonly numpadClip = viewChild.required<ElementRef<HTMLElement>>('numpadClip');
  private readonly settingsTab = viewChild.required<PullTab>('settingsTab');
  protected readonly options = viewChild<Popover>('options');
  protected readonly settingsAnchor = signal<HTMLButtonElement | null>(null);
  private readonly contentHeight = signal(0);
  protected readonly keyboardScale = signal(1);
  private readonly dragHeight = signal<number | null>(null);
  protected readonly numpadDrag = signal<number | null>(null);
  private verticalStart = 0;
  private horizontalStart = 0;
  private horizontalExtent = 1;
  private typingCode: string | null = null;
  // The browser cannot read the active OS input source. Remember only script
  // evidence from actual keystrokes; punctuation alone cannot establish a language.
  private observedScript: 'latin' | 'cyrillic' | 'other' | null = null;

  readonly pointerInteracted = output<void>();
  readonly isOpen = signal(false);
  readonly isDragging = computed(() => this.dragHeight() !== null);
  // The tag and cosmetic peeks float over the page without covering its flanks.
  readonly reservedHeight = computed(
    () => this.dragHeight() ?? (this.isOpen() ? this.contentHeight() : 0),
  );
  protected readonly keyboardPeek = signal(0);
  protected readonly numpadPeek = signal(0);
  protected readonly revealHeight = computed(
    () => this.reservedHeight() + (!this.isOpen() ? this.keyboardPeek() * 14 : 0),
  );
  protected readonly numpadProgress = computed(() =>
    this.needsNumpad()
      ? 1
      : (this.numpadDrag() ?? (this.settings.keyboardNumpad() ? 1 : this.numpadPeek() * 0.1)),
  );
  protected readonly numpadRatio = computed(() => this.numpadProgress() * NUMPAD_RATIO);
  protected readonly pressedKeys = signal<readonly string[]>([]);
  protected readonly errorKeys = signal<readonly string[]>([]);
  protected readonly expectedCharacter = this.trainer.expectedCharacter;
  protected readonly requiresCorrection = this.trainer.requiresCorrection;
  protected readonly needsNumpad = computed(
    () =>
      this.settings.keyboardGuidance() &&
      !this.requiresCorrection() &&
      keySequenceForCharacter(
        this.expectedCharacter() ?? '',
        this.layout.language(),
        this.layout.platform(),
        this.layout.layout(),
      ).some((stroke) => stroke.code.startsWith('Numpad')),
  );
  protected readonly numpadVisible = computed(
    () => this.settings.keyboardNumpad() || this.needsNumpad(),
  );
  protected readonly panelId = `keyboard-panel-${++nextDrawerId}`;
  protected readonly numpadId = `${this.panelId}-numpad`;

  constructor() {
    // Read the expected character before the typing field or its document handler
    // commits input. This also covers the first key that starts/resumes a session.
    const onKeydown = (event: KeyboardEvent) => this.showKey(event);
    const onBeforeInput = (event: Event) => this.showTypedKey(event as InputEvent);
    this.document.addEventListener('keydown', onKeydown, true);
    this.document.addEventListener('beforeinput', onBeforeInput, true);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('keydown', onKeydown, true);
      this.document.removeEventListener('beforeinput', onBeforeInput, true);
    });
    afterRenderEffect((onCleanup) => {
      this.settingsAnchor.set(this.settingsTab().buttonElement());
      const content = this.content().nativeElement;
      const mainBody = this.mainBody().nativeElement;
      const measure = () => {
        this.contentHeight.set(content.getBoundingClientRect().height);
        this.keyboardScale.set(mainBody.getBoundingClientRect().width / 810);
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(content);
      observer.observe(mainBody);
      onCleanup(() => observer.disconnect());
    });
  }

  protected toggle(event: MouseEvent): void {
    this.setOpen(!this.isOpen());
    if (event.detail > 0) this.pointerInteracted.emit();
  }

  protected startDrag(): void {
    // Catch the rendered position when a pointer interrupts an opening transition.
    this.verticalStart = clamp(
      (this.document.defaultView?.innerHeight ?? 0) -
        this.content().nativeElement.getBoundingClientRect().top,
      this.contentHeight(),
    );
    this.dragHeight.set(this.verticalStart);
    this.options()?.close(false);
  }

  protected moveDrag(event: TabDragEvent): void {
    this.dragHeight.set(clamp(this.verticalStart + event.distance, this.contentHeight()));
  }

  protected endDrag(event: TabDragEvent): void {
    if (event.moved) {
      const threshold = Math.min(56, this.contentHeight() * 0.2);
      this.setOpen(
        Math.abs(event.distance) >= threshold
          ? event.distance > 0
          : this.reservedHeight() > this.contentHeight() / 2,
      );
      this.pointerInteracted.emit();
    }
    this.cancelDrag();
  }

  protected cancelDrag(): void {
    this.dragHeight.set(null);
  }

  protected setOpen(open: boolean): void {
    this.isOpen.set(open);
    if (!open) {
      this.options()?.close(false);
      this.clearKeys();
      this.numpadPeek.set(0);
      this.numpadDrag.set(null);
    }
  }

  protected toggleNumpad(event: MouseEvent): void {
    this.setNumpad(!this.settings.keyboardNumpad());
    if (event.detail > 0) this.pointerInteracted.emit();
  }

  protected setNumpad(open: boolean): void {
    this.settings.setKeyboardNumpad(open);
  }

  protected startNumpadDrag(): void {
    this.horizontalExtent =
      this.mainBody().nativeElement.getBoundingClientRect().width * NUMPAD_RATIO;
    this.horizontalStart = clamp(
      this.numpadClip().nativeElement.getBoundingClientRect().width / this.horizontalExtent,
    );
    this.numpadDrag.set(this.horizontalStart);
  }

  protected moveNumpadDrag(event: TabDragEvent): void {
    this.numpadDrag.set(clamp(this.horizontalStart + event.distance / this.horizontalExtent));
  }

  protected endNumpadDrag(event: TabDragEvent): void {
    if (event.moved) {
      const threshold = Math.min(56, this.horizontalExtent * 0.2);
      this.setNumpad(
        Math.abs(event.distance) >= threshold ? event.distance > 0 : this.numpadProgress() > 0.5,
      );
      this.pointerInteracted.emit();
    }
    this.numpadDrag.set(null);
  }

  protected toggleOptions(): void {
    this.options()?.toggle();
  }

  protected setOptionsOpen(open: boolean): void {
    if (open) this.options()?.open();
    else this.options()?.close();
  }

  protected onOptionsOpened(): void {
    this.trainer.pause();
    this.clearKeys();
  }

  protected showKey(event: KeyboardEvent): void {
    if (!this.isOpen() || !event.code || event.isComposing || !this.isPracticeTarget(event.target))
      return;
    const character = event.key === 'Enter' ? '\n' : event.key;
    if (!this.matchesDisplayedLanguage(character)) {
      this.clearKeys();
      return;
    }
    if (segmentText(character).length === 1) this.typingCode = event.code;
    this.setKeyError(event.code, event.metaKey || event.ctrlKey || event.altKey ? null : character);
    this.pressedKeys.update((keys) => (keys.includes(event.code) ? keys : [...keys, event.code]));
  }

  private showTypedKey(event: InputEvent): void {
    // A modifier can produce text, e.g. Option+A → å on macOS. Once beforeinput
    // confirms actual text, evaluate it too, without treating shortcuts as errors.
    if (
      !this.isOpen() ||
      !this.typingCode ||
      !this.pressedKeys().includes(this.typingCode) ||
      event.isComposing ||
      event.inputType !== 'insertText' ||
      !this.isPracticeTarget(event.target)
    )
      return;
    if (!this.matchesDisplayedLanguage(event.data)) {
      this.clearKeys();
      return;
    }
    this.setKeyError(this.typingCode, event.data);
  }

  private matchesDisplayedLanguage(value: string | null): boolean {
    if (value && segmentText(value).length === 1) {
      if (/\p{Script=Latin}/u.test(value)) this.observedScript = 'latin';
      else if (/\p{Script=Cyrillic}/u.test(value)) this.observedScript = 'cyrillic';
      else if (/\p{Letter}/u.test(value)) this.observedScript = 'other';
    }
    const expectedScript = this.layout.language() === 'ru' ? 'cyrillic' : 'latin';
    return this.observedScript === null || this.observedScript === expectedScript;
  }

  private setKeyError(code: string, value: string | null): void {
    const session = this.trainer.session();
    const expected = this.expectedCharacter();
    const character = value === ' ' && expected === '\t' ? '\t' : value;
    const incorrect =
      session.status !== 'finished' &&
      expected !== null &&
      character !== null &&
      segmentText(character).length === 1 &&
      !this.trainer.isWrongLayout(character) &&
      (this.requiresCorrection() || !charactersMatch(character, expected));
    this.errorKeys.update((keys) =>
      incorrect
        ? keys.includes(code)
          ? keys
          : [...keys, code]
        : keys.filter((key) => key !== code),
    );
  }

  protected releaseKey(event: KeyboardEvent): void {
    if (this.typingCode === event.code) this.typingCode = null;
    // Meta shortcuts can swallow keyup for the other held keys on macOS.
    if (event.key === 'Meta') this.clearKeys();
    else {
      this.pressedKeys.update((keys) => keys.filter((code) => code !== event.code));
      this.errorKeys.update((keys) => keys.filter((code) => code !== event.code));
    }
  }

  protected onFocusChange(event: FocusEvent): void {
    if (!this.isPracticeTarget(event.target)) this.clearKeys();
  }

  private isPracticeTarget(target: EventTarget | null): boolean {
    if (this.document.querySelector('dialog[open], [popover]:popover-open:not([role="tooltip"])'))
      return false;
    const element = target instanceof Element ? target : null;
    if (element?.closest('app-typing-text .capture')) return true;
    return !element?.closest(
      'input, textarea, select, [contenteditable], [role="combobox"], button, a',
    );
  }

  protected resetInteraction(): void {
    this.clearKeys();
    this.cancelDrag();
    this.numpadDrag.set(null);
    this.keyboardPeek.set(0);
    this.numpadPeek.set(0);
  }

  private clearKeys(): void {
    this.typingCode = null;
    this.pressedKeys.set([]);
    this.errorKeys.set([]);
  }
}

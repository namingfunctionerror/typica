import { afterRenderEffect, Component, ElementRef, inject, viewChild } from '@angular/core';
import { TypingSessionService } from '../typing-session.service';
import { charactersMatch } from '../domain/text';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-typing-text',
  imports: [TranslatePipe],
  templateUrl: './typing-text.html',
  styleUrl: './typing-text.scss',
})
export class TypingText {
  private readonly trainer = inject(TypingSessionService);
  readonly session = this.trainer.session;
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private composing = false;

  constructor() {
    afterRenderEffect(() => {
      const session = this.session();
      const container = this.text().nativeElement;
      if (session.status === 'ready') container.scrollTop = 0;
      else {
        const cursor = container.querySelector<HTMLElement>('.current');
        if (cursor) {
          const top = cursor.offsetTop;
          if (
            top < container.scrollTop ||
            top + 28 > container.scrollTop + container.clientHeight
          ) {
            container.scrollTop = Math.max(0, top - container.clientHeight / 2);
          }
        }
      }
    });
  }

  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
    this.syncField();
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
    if (this.composing || inputEvent.isComposing) return;
    if (this.session().status === 'finished') {
      event.preventDefault();
      return;
    }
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
    this.moveCaretToEnd();
    this.composing = true;
  }
  compositionEnd(): void {
    this.composing = false;
    this.commitField();
  }

  scrollText(event: WheelEvent): void {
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

  private commitField(): void {
    const before = this.session().input.join('');
    const after = this.field().nativeElement.value;
    if (after.startsWith(before)) this.commit(after.slice(before.length));
    else this.syncField();
  }

  private commit(value: string): void {
    // A space enters an expected tab; Tab itself remains keyboard navigation.
    if (value === ' ' && this.session().characters[this.session().input.length] === '\t')
      value = '\t';
    if (value) this.trainer.type(value);
    this.syncField();
  }

  private syncField(): void {
    this.field().nativeElement.value = this.session().input.join('');
    this.moveCaretToEnd();
  }

  private moveCaretToEnd(): void {
    const field = this.field().nativeElement;
    field.setSelectionRange(field.value.length, field.value.length);
  }
}

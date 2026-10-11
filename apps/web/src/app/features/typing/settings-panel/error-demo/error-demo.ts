import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { createDemoPlayback } from '../typing-demo/demo-playback';
import { TypingDemoLine } from '../typing-demo/typing-demo-line';
import type { CaretStyle } from '../../../../state/app-settings.store';

export interface ErrorDemoFrame {
  text: string;
  key: string;
  delay: number;
}

/** A fixed demonstration, independent of the actual typing session and its metrics. */
export function errorDemoFrames(stopOnError: boolean): readonly ErrorDemoFrame[] {
  return [
    { text: '', key: '', delay: 700 },
    { text: 't', key: 't', delay: 280 },
    { text: 'ty', key: 'y', delay: 280 },
    { text: 'tyx', key: 'x', delay: stopOnError ? 900 : 280 },
    ...(stopOnError
      ? []
      : [
          { text: 'tyxx', key: 'x', delay: 280 },
          { text: 'tyxxx', key: 'x', delay: 850 },
          { text: 'tyxx', key: 'Backspace', delay: 320 },
          { text: 'tyx', key: 'Backspace', delay: 320 },
        ]),
    { text: 'ty', key: 'Backspace', delay: 650 },
    { text: 'typ', key: 'p', delay: 280 },
    { text: 'typi', key: 'i', delay: 280 },
    { text: 'typic', key: 'c', delay: 280 },
    { text: 'typica', key: 'a', delay: 280 },
    { text: 'typica.', key: '.', delay: 1500 },
  ];
}

@Component({
  selector: 'app-error-demo',
  imports: [TranslatePipe, TypingDemoLine],
  template: `
    <div
      class="demo"
      [class.static-demo]="reducedMotion()"
      role="img"
      [attr.aria-label]="
        (stopOnError()
          ? 'settings.errorDemo.stopDescription'
          : 'settings.errorDemo.continueDescription'
        ) | translate
      "
    >
      <div class="demo-heading" aria-hidden="true">
        <span>{{ 'settings.errorDemo.title' | translate }}</span>
        @if (!reducedMotion()) {
          <kbd [class.backspace]="frame().key === 'Backspace'">{{ frame().key || '·' }}</kbd>
        }
      </div>
      @if (reducedMotion()) {
        <div class="static-sequence" aria-hidden="true">
          <span
            ><span class="correct">ty</span
            ><span class="incorrect">{{ stopOnError() ? 'x' : 'xxx' }}</span></span
          >
          <span class="arrow">→</span><kbd>Backspace</kbd><span class="arrow">→</span
          ><span class="correct">typica.</span>
        </div>
      } @else {
        <app-typing-demo-line
          [target]="target"
          [text]="frame().text"
          [caretStyle]="caretStyle()"
          [stopOnError]="stopOnError()"
        />
      }
    </div>
  `,
  styleUrl: './error-demo.scss',
})
export class ErrorDemo {
  readonly caretStyle = input<CaretStyle>('line');
  readonly stopOnError = input(true);
  readonly active = input(true);
  protected readonly target = 'typica.';
  private readonly frames = computed(() => errorDemoFrames(this.stopOnError()));
  private readonly playback = createDemoPlayback(this.frames, this.active);
  protected readonly reducedMotion = this.playback.reducedMotion;
  protected readonly frame = this.playback.frame;
}

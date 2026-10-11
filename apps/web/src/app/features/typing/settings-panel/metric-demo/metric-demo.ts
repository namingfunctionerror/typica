import { Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../../state/app-settings.store';
import { MetricToggle } from '../../../../shared/metric-toggle/metric-toggle';
import { speedInUnit } from '../../domain/typing-metrics';
import { createDemoPlayback } from '../typing-demo/demo-playback';
import { TypingDemoLine } from '../typing-demo/typing-demo-line';
import { metricDemoFrames, metricDemoStillIndex, type MetricDemoKind } from './metric-demo-frames';

@Component({
  selector: 'app-metric-demo',
  imports: [TranslatePipe, TypingDemoLine, MetricToggle],
  host: { '[attr.data-kind]': 'kind()' },
  template: `
    <div class="demo" [attr.aria-label]="'settings.metricDemo.' + kind() | translate" role="group">
      <div class="demo-heading" aria-hidden="true">
        <span>{{ 'settings.errorDemo.title' | translate }}</span>
        @if (frame().key === 'Backspace' && !reducedMotion()) {
          <kbd>Backspace</kbd>
        }
      </div>
      <app-typing-demo-line
        [target]="target()"
        [text]="frame().text"
        [showCaret]="!reducedMotion()"
        [caretStyle]="settings.caretStyle()"
        [stopOnError]="settings.stopOnError()"
      />
      <div class="demo-counter" [class.speed-counter]="kind() === 'speed'">
        @switch (kind()) {
          @case ('speed') {
            <strong data-testid="demo-speed">{{ speed() }}</strong>
            <app-metric-toggle
              [state]="settings.speedUnit()"
              [text]="'units.' + settings.speedUnit() | translate"
              [label]="
                ('settings.speedUnit' | translate) +
                ': ' +
                speed() +
                ' ' +
                ('units.' + settings.speedUnit() | translate)
              "
              (toggled)="settings.setSpeedUnit(settings.speedUnit() === 'cpm' ? 'wpm' : 'cpm')"
            />
          }
          @case ('errors') {
            <span>{{ 'typing.errors' | translate }}</span>
            <app-metric-toggle
              [state]="settings.errorDisplay()"
              [text]="errors()"
              [label]="('settings.errorDisplay' | translate) + ': ' + errors()"
              testId="demo-errors"
              (toggled)="
                settings.setErrorDisplay(
                  settings.errorDisplay() === 'count' ? 'percentage' : 'count'
                )
              "
            />
          }
          @case ('progress') {
            <app-metric-toggle
              [state]="settings.progressUnit()"
              [text]="progress()"
              [suffix]="'catalog.' + settings.progressUnit() | translate"
              [label]="
                ('settings.progressUnit' | translate) +
                ': ' +
                progress() +
                ' ' +
                ('catalog.' + settings.progressUnit() | translate)
              "
              testId="demo-progress"
              (toggled)="
                settings.setProgressUnit(
                  settings.progressUnit() === 'characters' ? 'words' : 'characters'
                )
              "
            />
          }
        }
      </div>
    </div>
  `,
  styleUrl: './metric-demo.scss',
})
export class MetricDemo {
  readonly kind = input<MetricDemoKind>('speed');
  readonly active = input(true);
  protected readonly settings = inject(AppSettingsStore);
  private readonly translate = inject(TranslateService);
  protected readonly target = computed(() => {
    this.settings.language();
    return this.translate.instant('settings.metricDemo.text') as string;
  });
  private readonly frames = computed(() =>
    metricDemoFrames(this.target(), this.kind(), {
      stopOnError: this.settings.stopOnError(),
      mergeErrors: this.settings.mergeErrors(),
    }),
  );
  private readonly playback = createDemoPlayback(this.frames, this.active, metricDemoStillIndex);
  protected readonly frame = this.playback.frame;
  protected readonly reducedMotion = this.playback.reducedMotion;
  protected readonly speed = computed(() =>
    Math.round(speedInUnit(this.frame().metrics.charactersPerMinute, this.settings.speedUnit())),
  );
  protected readonly errors = computed(() =>
    this.settings.errorDisplay() === 'percentage'
      ? `${this.frame().metrics.errorPercentage.toFixed(1)}%`
      : String(this.frame().metrics.errors),
  );
  protected readonly progress = computed(() => {
    const metrics = this.frame().metrics;
    return this.settings.progressUnit() === 'words'
      ? `${metrics.typedWords} / ${metrics.totalWords}`
      : `${metrics.typedCharacters} / ${metrics.totalCharacters}`;
  });
}

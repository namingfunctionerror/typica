import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HistoryService } from '../../history/history.service';
import { ResultSurface } from '../../../shared/result-surface/result-surface';
import { TranslatePipe } from '@ngx-translate/core';
import { TypingSessionStore } from '../typing-session.store';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DialogBackdrop } from '../../../shared/dialog-backdrop/dialog-backdrop';
import { TextAssessmentService } from '../data/text-assessment.service';
import { MIN_ASSESSMENT_LENGTH } from '../domain/text-assessment';
import { getResultAppearance } from '../domain/result-appearance';
import { ResultsContent, type ResultPresentation } from '../results-content/results-content';

let nextDialogId = 0;

@Component({
  selector: 'app-results-dialog',
  imports: [TranslatePipe, DialogBackdrop, ResultsContent, ResultSurface],
  templateUrl: './results-dialog.html',
  styleUrl: './results-dialog.scss',
})
export class ResultsDialog {
  readonly closeOnBackdrop = input(true);
  readonly preview = input<ResultPresentation | null>(null);
  private readonly trainer = inject(TypingSessionStore, { optional: true });
  private readonly settings = inject(AppSettingsStore);
  private readonly assessmentService = inject(TextAssessmentService);
  protected readonly history = inject(HistoryService);
  protected readonly idPrefix = `result-dialog-${++nextDialogId}`;
  protected readonly presentation = computed<ResultPresentation | null>(() => {
    const preview = this.preview();
    if (preview) return preview;
    if (!this.trainer) return null;
    const metrics = this.trainer.metrics();
    return {
      origin: this.trainer.passage() ? 'catalog' : 'custom',
      score: metrics.score,
      speed: this.speed(),
      time: this.time(),
      unit: this.unit(),
      typedCharacters: metrics.typedCharacters,
      errors: metrics.scoringErrors,
      errorPercentage: metrics.scoringErrorPercentage,
      averageKeyIntervalMs: metrics.averageKeyIntervalMs,
      shortSample: metrics.totalCharacters < MIN_ASSESSMENT_LENGTH || metrics.elapsedMs < 60_000,
      assessment: this.trainer.passage()
        ? (this.trainer.passage()!.assessment ??
          this.assessmentService.assessCatalog(
            this.trainer.originalText(),
            this.trainer.passage()!.language,
          ))
        : this.assessmentService.assess(this.trainer.originalText(), this.settings.textLanguage()),
      passageTitle: this.trainer.passage()?.title ?? null,
    };
  });
  protected readonly rarity = computed(() => {
    const result = this.presentation();
    return result ? getResultAppearance(result) : 'common';
  });
  readonly time = input('');
  readonly speed = input(0);
  readonly unit = input('');
  readonly repeat = output<void>();
  readonly next = output<void>();
  readonly closed = output<void>();
  protected readonly visible = signal(false);
  protected readonly revealRequest = signal(0);
  private lastCelebratedSession: object | null = null;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    if (this.dialog().nativeElement.open) return;
    const session = this.trainer?.session();
    if (
      this.preview() ||
      (session?.status === 'finished' && session !== this.lastCelebratedSession)
    ) {
      this.lastCelebratedSession = session ?? null;
      this.revealRequest.update((revision) => revision + 1);
    }
    this.visible.set(true);
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClosed(): void {
    this.visible.set(false);
    this.closed.emit();
  }

  protected repeatText(): void {
    this.close();
    this.repeat.emit();
  }

  protected nextText(): void {
    this.close();
    this.next.emit();
  }
}

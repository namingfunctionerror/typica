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
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import type { CatalogLanguage, HistoryAttempt, SavedAttempt } from '@typica/contracts';
import type { WordOptions } from '@typica/typing-core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { DialogBackdrop } from '../../shared/dialog-backdrop/dialog-backdrop';
import { ResultSurface } from '../../shared/result-surface/result-surface';
import { getResultAppearance } from '../typing/domain/result-appearance';
import { ResultsContent } from '../typing/results-content/results-content';
import { presentSavedAttempt } from './history-presentation';
import { TimedResultsContent } from '../timed-test/timed-results-content/timed-results-content';

@Component({
  selector: 'app-history-result-dialog',
  imports: [TranslatePipe, ResultsContent, TimedResultsContent, ResultSurface, DialogBackdrop],
  templateUrl: './history-result-dialog.html',
  styleUrl: './history-result-dialog.scss',
})
export class HistoryResultDialog {
  readonly languages = input<readonly CatalogLanguage[]>([]);
  readonly repeat = output<SavedAttempt>();
  readonly timedRepeat = output<WordOptions>();
  protected readonly settings = inject(AppSettingsStore);
  private readonly translate = inject(TranslateService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly selected = signal<HistoryAttempt | null>(null);
  protected readonly timed = computed(() => {
    const attempt = this.selected();
    return attempt?.kind === 'timed' ? attempt : null;
  });
  protected readonly canRepeat = computed(() => {
    const attempt = this.selected();
    return (
      attempt &&
      (attempt.kind === 'timed' || (attempt.origin === 'catalog' && !!attempt.textVersionId))
    );
  });
  protected readonly revealRevision = signal(0);
  protected readonly result = computed(() => {
    const attempt = this.selected();
    this.settings.language();
    return attempt && attempt.kind !== 'timed'
      ? presentSavedAttempt(
          attempt,
          this.settings.speedUnit(),
          this.translate.instant(`units.${this.settings.speedUnit()}`),
        )
      : null;
  });
  protected readonly rarity = computed(() => {
    const result = this.result();
    return result ? getResultAppearance(result) : 'common';
  });
  protected readonly date = computed(() => {
    const attempt = this.selected();
    return attempt
      ? new Intl.DateTimeFormat(this.settings.language(), {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(attempt.finishedAt))
      : '';
  });
  protected readonly languageName = computed(() => {
    const code = this.selected()?.language;
    return this.languages().find((language) => language.code === code)?.nativeName ?? code ?? '';
  });

  open(attempt: HistoryAttempt): void {
    this.selected.set(attempt);
    this.revealRevision.update((revision) => revision + 1);
    if (!this.dialog().nativeElement.open) this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected repeatAttempt(): void {
    const attempt = this.selected();
    if (!attempt) return;
    if (attempt.kind === 'timed') {
      this.close();
      this.timedRepeat.emit(attempt.options);
      return;
    }
    if (attempt.origin !== 'catalog' || !attempt.textVersionId) return;
    this.close();
    this.repeat.emit(attempt);
  }
}

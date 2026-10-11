import { Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { HistoryAttempt } from '@typica/contracts';
import { getResultAppearance } from '../typing/domain/result-appearance';
import { formatAttemptDuration } from './history-presentation';

@Component({
  selector: 'app-history-attempt-row',
  imports: [TranslatePipe],
  templateUrl: './history-attempt-row.html',
  styleUrl: './history-attempt-row.scss',
})
export class HistoryAttemptRow {
  readonly attempt = input.required<HistoryAttempt>();
  readonly date = input.required<string>();
  readonly languageName = input.required<string>();
  readonly speed = input.required<number>();
  readonly speedUnit = input.required<string>();
  readonly errorPercentage = input.required<string>();
  readonly open = output<void>();
  protected readonly practice = computed(() => {
    const attempt = this.attempt();
    return attempt.kind === 'timed' ? null : attempt;
  });
  protected readonly rarity = computed(() => {
    const practice = this.practice();
    return practice ? getResultAppearance(practice) : 'common';
  });
  protected readonly score = computed(() => {
    const practice = this.practice();
    return practice ? Math.floor(practice.score) : null;
  });
  protected readonly duration = computed(() => {
    const attempt = this.attempt();
    return formatAttemptDuration(
      attempt.kind === 'timed' ? attempt.durationMs : attempt.activeDurationMs,
    );
  });
}

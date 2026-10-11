import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { TimedMetrics } from '@typica/typing-core';
import type { SpeedUnit } from '../../../state/app-settings.store';
import { speedInUnit } from '../../typing/domain/typing-metrics';

@Component({
  selector: 'app-timed-results-content',
  imports: [TranslatePipe],
  templateUrl: './timed-results-content.html',
  styleUrl: './timed-results-content.scss',
})
export class TimedResultsContent {
  readonly metrics = input.required<TimedMetrics>();
  readonly speedUnit = input.required<SpeedUnit>();
  protected readonly speed = computed(() =>
    Math.round(speedInUnit(this.metrics().charactersPerMinute, this.speedUnit())),
  );
  protected readonly rawSpeed = computed(() =>
    Math.round(speedInUnit(this.metrics().rawCharactersPerMinute, this.speedUnit())),
  );
}

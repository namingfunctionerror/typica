import { Injectable, inject } from '@angular/core';
import type {
  AttemptFinish,
  AttemptRules,
  AttemptStart,
  RulesChange,
  TextAssessment,
} from '@typica/contracts';
import { HistoryService } from './history.service';
import { AnalyticsService } from '../../analytics/analytics.service';

export interface RecordableSession {
  startedAt: number | null;
  finishedAt: number | null;
  status: string;
  errors: number;
  scoringErrors: number;
  countedInputs: number;
  keyIntervalSamples: number;
  pausedDurationMs: number;
  recoveredDurationMs?: number;
}
export interface AttemptObservation {
  session: RecordableSession;
  textVersionId: string | null;
  origin: 'catalog' | 'custom';
  language: string;
  keyboardPlatform: string;
  rules: AttemptRules;
  metrics: {
    totalCharacters: number;
    typedCharacters: number;
    correctCharacters: number;
    elapsedMs: number;
    averageKeyIntervalMs: number | null;
  };
  assessment: TextAssessment;
}

/** Records facts at lifecycle boundaries; never stores input or pasted text. */
@Injectable()
export class AttemptRecorder {
  private readonly history = inject(HistoryService);
  private readonly analytics = inject(AnalyticsService);
  private active: AttemptStart | null = null;
  private startedAt: number | null = null;
  private changes: RulesChange[] = [];
  private latestRules: AttemptRules | null = null;
  private complete = false;

  observe(observation: AttemptObservation): void {
    const { session, metrics, rules } = observation;
    if (session.startedAt === null) {
      this.reset();
      return;
    }
    // There is no catalog attempt without an immutable server revision.
    if (observation.origin === 'catalog' && !observation.textVersionId) return;
    if (!this.active || session.startedAt !== this.startedAt) {
      this.reset();
      this.startedAt = session.startedAt;
      this.complete = false;
      this.latestRules = { ...rules };
      this.active = {
        id: crypto.randomUUID(),
        origin: observation.origin,
        textVersionId: observation.textVersionId,
        language: observation.language,
        totalCharacters: metrics.totalCharacters,
        startedAt: new Date(performance.timeOrigin + session.startedAt).toISOString(),
        keyboardPlatform: observation.keyboardPlatform,
        rules: { ...rules },
      };
      this.history.start(this.active);
      this.analytics.practiceStarted({
        mode: 'practice',
        language: this.active.language,
        source: this.active.origin,
      });
    }
    if (this.complete) return;
    if (JSON.stringify(rules) !== JSON.stringify(this.latestRules)) {
      this.changes.push({
        elapsedMs: Math.max(0, performance.now() - session.startedAt),
        rules: { ...rules },
      });
      this.latestRules = { ...rules };
    }
    if (session.status !== 'finished' || session.finishedAt === null) return;
    const recoveredDurationMs = session.recoveredDurationMs ?? 0;
    const result: AttemptFinish = {
      ...this.active,
      finishedAt: new Date(performance.timeOrigin + session.finishedAt).toISOString(),
      activeDurationMs: metrics.elapsedMs,
      typedCharacters: metrics.typedCharacters,
      correctCharacters: metrics.correctCharacters,
      scoringErrors: session.scoringErrors,
      displayErrors: session.errors,
      countedInputs: session.countedInputs,
      averageKeyIntervalMs: metrics.averageKeyIntervalMs,
      keyIntervalSamples: session.keyIntervalSamples,
      pausedDurationMs: Math.max(0, session.pausedDurationMs - recoveredDurationMs),
      recoveredDurationMs,
      rulesChanges: [...this.changes],
      // Unsupported-character samples can reveal custom text, even its full contents.
      assessment:
        observation.origin === 'custom'
          ? { ...observation.assessment, unsupportedCharacters: [] }
          : observation.assessment,
    };
    this.complete = true;
    this.history.finish(result);
    this.analytics.practiceCompleted({
      mode: 'practice',
      language: this.active.language,
      source: this.active.origin,
    });
  }
  reset(): void {
    if (this.active && !this.complete) this.history.abandon(this.active.id);
    this.active = null;
    this.startedAt = null;
    this.changes = [];
    this.latestRules = null;
    this.complete = false;
  }
}

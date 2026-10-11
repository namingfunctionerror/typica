import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { assessText } from '@typica/typing-core';
import { AttemptRecorder, type AttemptObservation } from './attempt-recorder.service';
import { HistoryService } from './history.service';
import { AnalyticsService } from '../../analytics/analytics.service';

describe('AttemptRecorder', () => {
  let recorder: AttemptRecorder;
  let analytics: {
    practiceStarted: ReturnType<typeof vi.fn>;
    practiceCompleted: ReturnType<typeof vi.fn>;
  };
  let history: {
    start: ReturnType<typeof vi.fn>;
    finish: ReturnType<typeof vi.fn>;
    abandon: ReturnType<typeof vi.fn>;
  };
  const observation = (): AttemptObservation => ({
    session: {
      startedAt: 100,
      finishedAt: null,
      status: 'running',
      errors: 1,
      scoringErrors: 2,
      countedInputs: 8,
      keyIntervalSamples: 4,
      pausedDurationMs: 0,
    },
    origin: 'custom',
    textVersionId: null,
    language: 'en',
    keyboardPlatform: 'mac',
    rules: { stopOnError: true, mergeErrors: true, recoverPauseTime: false },
    metrics: {
      totalCharacters: 5,
      typedCharacters: 1,
      correctCharacters: 1,
      elapsedMs: 0,
      averageKeyIntervalMs: 100,
    },
    assessment: assessText('hello'),
  });
  beforeEach(() => {
    history = { start: vi.fn(), finish: vi.fn(), abandon: vi.fn() };
    analytics = { practiceStarted: vi.fn(), practiceCompleted: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        AttemptRecorder,
        { provide: HistoryService, useValue: history },
        { provide: AnalyticsService, useValue: analytics },
      ],
    });
    recorder = TestBed.inject(AttemptRecorder);
  });
  it('persists exactly one finish with stable ID and raw counters', () => {
    const attempt = observation();
    recorder.observe(attempt);
    attempt.session = { ...attempt.session, status: 'finished', finishedAt: 1100 };
    attempt.metrics = {
      ...attempt.metrics,
      typedCharacters: 5,
      correctCharacters: 5,
      elapsedMs: 1000,
    };
    recorder.observe(attempt);
    recorder.observe(attempt);
    recorder.reset();
    expect(history.finish).toHaveBeenCalledTimes(1);
    expect(history.finish.mock.calls[0][0]).toMatchObject({
      id: history.start.mock.calls[0][0].id,
      scoringErrors: 2,
      activeDurationMs: 1000,
    });
    expect(history.abandon).not.toHaveBeenCalled();
    expect(JSON.stringify(history.finish.mock.calls[0][0])).not.toContain('hello');
    expect(analytics.practiceStarted).toHaveBeenCalledExactlyOnceWith({
      mode: 'practice',
      language: 'en',
      source: 'custom',
    });
    expect(analytics.practiceCompleted).toHaveBeenCalledExactlyOnceWith({
      mode: 'practice',
      language: 'en',
      source: 'custom',
    });
  });
  it('strips source character samples from custom assessment before saving', () => {
    const attempt = observation();
    attempt.assessment = { ...attempt.assessment, unsupportedCharacters: ['秘', '密'] };
    attempt.session = { ...attempt.session, status: 'finished', finishedAt: 1100 };
    recorder.observe(attempt);
    const result = history.finish.mock.calls[0][0];
    expect(result.assessment.unsupportedCharacters).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('秘');
    expect(attempt.assessment.unsupportedCharacters).toEqual(['秘', '密']);
  });
  it('records rules changes and separates recovered time from actual pauses', () => {
    const attempt = observation();
    recorder.observe(attempt);
    attempt.rules.recoverPauseTime = true;
    recorder.observe(attempt);
    attempt.session = {
      ...attempt.session,
      status: 'finished',
      finishedAt: 2100,
      pausedDurationMs: 1000,
      recoveredDurationMs: 200,
    };
    recorder.observe(attempt);
    expect(history.finish.mock.calls[0][0]).toMatchObject({
      pausedDurationMs: 800,
      recoveredDurationMs: 200,
      rules: { recoverPauseTime: false },
      rulesChanges: [{ rules: { recoverPauseTime: true } }],
    });
  });
  it('abandons a started attempt on reset but never records an untouched text', () => {
    const attempt = observation();
    attempt.session.startedAt = null;
    recorder.observe(attempt);
    expect(history.start).not.toHaveBeenCalled();
    expect(analytics.practiceStarted).not.toHaveBeenCalled();
    attempt.session.startedAt = 100;
    recorder.observe(attempt);
    recorder.reset();
    expect(history.abandon).toHaveBeenCalledWith(history.start.mock.calls[0][0].id);
    expect(analytics.practiceCompleted).not.toHaveBeenCalled();
  });
});

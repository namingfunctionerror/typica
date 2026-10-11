import { describe, expect, it } from 'vitest';
import { speedInUnit } from '../../domain/typing-metrics';
import { metricDemoFrames, metricDemoStillIndex } from './metric-demo-frames';

describe('metric demonstration practice metrics', () => {
  const target = 'type with care';

  it('converts CPM to five-character WPM independently of the three lexical words', () => {
    const frames = metricDemoFrames(target, 'speed', { stopOnError: true, mergeErrors: true });
    const end = frames.at(-1)!;
    expect(end.metrics.correctCharacters).toBe(14);
    expect(end.metrics.totalWords).toBe(3);
    expect(end.metrics.charactersPerMinute).toBeCloseTo((14 * 60000) / (13 * 260));
    expect(speedInUnit(end.metrics.charactersPerMinute, 'wpm')).toBeCloseTo(
      ((14 / 5) * 60000) / (13 * 260),
    );
    expect(speedInUnit(end.metrics.charactersPerMinute, 'wpm')).not.toBeCloseTo(
      (3 * 60000) / (13 * 260),
    );
  });

  it('counts grouped error spans or individual errors and keeps cumulative errors after correction', () => {
    for (const mergeErrors of [true, false]) {
      const frames = metricDemoFrames(target, 'errors', { stopOnError: false, mergeErrors });
      const wrong = frames[metricDemoStillIndex(frames)];
      expect(wrong.text).toBe('tyxx');
      expect(wrong.metrics.errors).toBe(mergeErrors ? 1 : 2);
      expect(wrong.metrics.errorPercentage).toBeCloseTo(((mergeErrors ? 1 : 2) / 14) * 100);
      expect(
        frames.filter((frame) => frame.key === 'Backspace').map((frame) => frame.text),
      ).toEqual(mergeErrors ? ['ty'] : ['tyx', 'ty']);
      expect(frames.at(-1)?.metrics.errors).toBe(mergeErrors ? 1 : 2);
      expect(frames.at(-1)?.metrics.correctCharacters).toBe(14);
    }
    const stopped = metricDemoFrames(target, 'errors', { stopOnError: true, mergeErrors: true });
    expect(stopped[metricDemoStillIndex(stopped)].text).toBe('tyx');
    expect(stopped.at(-1)?.metrics.errors).toBe(1);
  });

  it('advances lexical progress only when each word is complete and leaves a useful static partial example', () => {
    const frames = metricDemoFrames(target, 'progress', { stopOnError: true, mergeErrors: true });
    expect(frames.find((frame) => frame.text === 'typ')?.metrics.typedWords).toBe(0);
    expect(frames.find((frame) => frame.text === 'type')?.metrics.typedWords).toBe(1);
    expect(frames.find((frame) => frame.text === 'type wit')?.metrics.typedWords).toBe(1);
    expect(frames.find((frame) => frame.text === 'type with')?.metrics.typedWords).toBe(2);
    expect(frames.at(-1)?.metrics.typedWords).toBe(3);
    const still = frames[metricDemoStillIndex(frames)];
    expect(still.text).toBe('type with ca');
    expect(still.metrics.typedWords).toBe(2);
    expect(still.metrics.totalWords).toBe(3);
  });

  it('handles a short or empty sample without inserting an uncorrectable final error', () => {
    expect(metricDemoFrames('', 'errors', { stopOnError: false, mergeErrors: true })).toHaveLength(
      1,
    );
    expect(
      metricDemoFrames('a b', 'errors', { stopOnError: false, mergeErrors: true }).at(-1)?.text,
    ).toBe('a b');
  });
});

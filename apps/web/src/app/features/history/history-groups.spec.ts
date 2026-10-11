import { describe, expect, it } from 'vitest';
import type { HistoryAttempt } from '@typica/contracts';
import { groupHistoryByDay } from './history-groups';

const attempt = (id: string, finishedAt: Date) =>
  ({ id, finishedAt: finishedAt.toISOString(), kind: 'practice' }) as HistoryAttempt;

describe('history calendar groups', () => {
  it('groups today, yesterday across a year boundary, and older dates in API order', () => {
    const now = new Date(2026, 0, 1, 0, 15);
    const records = [
      attempt('1', new Date(2026, 0, 1, 0, 10)),
      attempt('2', new Date(2025, 11, 31, 23, 59)),
      attempt('3', new Date(2025, 11, 31, 1)),
      attempt('4', new Date(2025, 11, 29, 10)),
    ];
    const groups = groupHistoryByDay(records, 'en', now);
    expect(groups.map((group) => group.label)).toEqual(['Today', 'Yesterday', 'December 29, 2025']);
    expect(groups[1].attempts.map((row) => row.id)).toEqual(['2', '3']);
  });
  it('uses calendar dates even when less than 24 hours apart and localizes labels', () => {
    const now = new Date(2026, 2, 9, 1);
    expect(groupHistoryByDay([attempt('1', new Date(2026, 2, 8, 23))], 'ru', now)[0].label).toBe(
      'Вчера',
    );
    expect(groupHistoryByDay([], 'en', now)).toEqual([]);
  });
});

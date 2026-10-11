import type { HistoryAttempt } from '@typica/contracts';
import type { Language } from '../../i18n/languages';

const relativeLabels: Record<Language, readonly [string, string]> = {
  en: ['Today', 'Yesterday'],
  ru: ['Сегодня', 'Вчера'],
  es: ['Hoy', 'Ayer'],
  pt: ['Hoje', 'Ontem'],
  'pt-PT': ['Hoje', 'Ontem'],
  it: ['Oggi', 'Ieri'],
  de: ['Heute', 'Gestern'],
  fr: ['Aujourd’hui', 'Hier'],
};

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Calendar days in the viewer's timezone, including DST and year boundaries. */
export function groupHistoryByDay(
  attempts: readonly HistoryAttempt[],
  language: Language,
  now = new Date(),
): { key: string; label: string; attempts: HistoryAttempt[] }[] {
  const today = dayKey(now);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = dayKey(yesterdayDate);
  const formatter = new Intl.DateTimeFormat(language === 'pt' ? 'pt-BR' : language, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const groups = new Map<string, { key: string; label: string; attempts: HistoryAttempt[] }>();
  for (const attempt of attempts) {
    const date = new Date(attempt.finishedAt);
    const valid = !Number.isNaN(date.getTime());
    const key = valid ? dayKey(date) : 'unknown';
    let group = groups.get(key);
    if (!group) {
      const label =
        key === today
          ? relativeLabels[language][0]
          : key === yesterday
            ? relativeLabels[language][1]
            : valid
              ? formatter.format(date)
              : '—';
      group = { key, label, attempts: [] };
      groups.set(key, group);
    }
    group.attempts.push(attempt);
  }
  return [...groups.values()];
}

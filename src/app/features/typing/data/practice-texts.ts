import type { PracticeText } from './practice-text.model';
import { ENGLISH_PRACTICE_TEXTS } from './practice-texts.en';
import { ENGLISH_LITERARY_TEXTS, RUSSIAN_LITERARY_TEXTS } from './practice-texts.literature';
import { RUSSIAN_PRACTICE_TEXTS } from './practice-texts.ru';

export const DEFAULT_PRACTICE_TEXT =
  'Классическая симфония обычно длится 35-45 минут и исполняется оркестром из 80-100 музыкантов. Первая скрипка издает звук частотой 440 герц (нота "ля"). Концертный рояль имеет 88 клавиш и более 230 струн, а его настройка занимает 1.5-2 часа! В партитуре симфонии № 9 Бетховена содержится 2824 такта, а премьера произведения в 1824 году длилась 67 минут.';

export const PRACTICE_TEXTS: readonly PracticeText[] = [
  {
    id: 'ru-001',
    language: 'ru',
    title: 'Классическая симфония',
    category: 'culture',
    text: DEFAULT_PRACTICE_TEXT,
    source: { kind: 'existing' },
  },
  ...RUSSIAN_PRACTICE_TEXTS,
  ...RUSSIAN_LITERARY_TEXTS,
  ...ENGLISH_PRACTICE_TEXTS,
  ...ENGLISH_LITERARY_TEXTS,
];

import type { TextAssessment } from '@typica/typing-core';
import type { Language } from '../../../i18n/languages';

export type PracticeLanguage = Language;

export type PracticeTextCategory = string;

export interface PracticeTextSource {
  readonly kind: 'literature';
  readonly author: string;
  readonly work: string;
  readonly url: string;
}

export interface PracticeText {
  readonly id: string;
  readonly versionId?: string;
  readonly version?: number;
  readonly assessment?: TextAssessment;
  readonly language: PracticeLanguage;
  readonly title: string;
  readonly category: PracticeTextCategory;
  readonly tags: readonly string[];
  readonly text: string;
  readonly source: PracticeTextSource;
}

export type PracticeLanguage = 'en' | 'ru';

export type PracticeTextCategory =
  | 'nature'
  | 'travel'
  | 'science'
  | 'technology'
  | 'culture'
  | 'daily-life'
  | 'work'
  | 'food'
  | 'sport'
  | 'creativity'
  | 'literature';

export type PracticeTextSource =
  | { readonly kind: 'original' | 'existing' }
  | {
      readonly kind: 'literature';
      readonly author: string;
      readonly work: string;
      readonly url: string;
    };

export interface PracticeText {
  readonly id: string;
  readonly language: PracticeLanguage;
  readonly title: string;
  readonly category: PracticeTextCategory;
  readonly text: string;
  readonly source: PracticeTextSource;
}

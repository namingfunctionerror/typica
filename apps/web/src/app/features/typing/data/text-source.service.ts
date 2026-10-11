import { computed, Injectable, signal } from '@angular/core';
import type { PracticeLanguage, PracticeText, PracticeTextCategory } from './practice-text.model';

@Injectable({ providedIn: 'root' })
export class TextSourceService {
  private readonly texts = signal<readonly PracticeText[]>([]);
  readonly languages = computed(() => [...new Set(this.texts().map((text) => text.language))]);

  /** Older offline catalogs may predate an otherwise supported interface language. */
  resolveLanguage(preferred: PracticeLanguage, current?: PracticeLanguage): PracticeLanguage {
    const available = this.languages();
    return (
      [preferred, current, 'en' as const, available[0]].find(
        (language): language is PracticeLanguage =>
          language !== undefined && available.includes(language),
      ) ?? preferred
    );
  }

  /** Populate once the API (or its revision cache) has loaded, before creating a session. */
  setTexts(texts: readonly PracticeText[]): void {
    this.texts.set(texts);
  }
  getDefaultText(): string {
    return this.texts().find((text) => text.id === 'ru-001')?.text ?? this.texts()[0]?.text ?? '';
  }
  getTexts(language: PracticeLanguage): readonly PracticeText[] {
    return this.texts().filter((passage) => passage.language === language);
  }
  getRandomText(
    language: PracticeLanguage,
    excludeId?: string,
    category?: PracticeTextCategory,
    tag?: string,
  ): PracticeText {
    const texts = this.getTexts(language).filter(
      (passage) =>
        (!category || passage.category === category) && (!tag || passage.tags.includes(tag)),
    );
    const alternatives = texts.filter((passage) => passage.id !== excludeId);
    const candidates = alternatives.length ? alternatives : texts;
    if (!candidates.length)
      throw new Error(`No practice texts are available for language "${language}".`);
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}

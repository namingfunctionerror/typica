import { Injectable } from '@angular/core';
import type { PracticeLanguage, PracticeText } from './practice-text.model';
import { DEFAULT_PRACTICE_TEXT, PRACTICE_TEXTS } from './practice-texts';

@Injectable({ providedIn: 'root' })
export class TextSourceService {
  getDefaultText(): string {
    return DEFAULT_PRACTICE_TEXT;
  }

  getTexts(language: PracticeLanguage): readonly PracticeText[] {
    return PRACTICE_TEXTS.filter((passage) => passage.language === language);
  }

  getRandomText(language: PracticeLanguage, excludeId?: string): PracticeText {
    const texts = this.getTexts(language);
    const alternatives = texts.filter((passage) => passage.id !== excludeId);
    const candidates = alternatives.length > 0 ? alternatives : texts;

    if (candidates.length === 0) {
      throw new Error(`No practice texts are available for language "${language}".`);
    }

    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}

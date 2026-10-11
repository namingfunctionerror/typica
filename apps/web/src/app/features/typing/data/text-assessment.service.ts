import { Injectable } from '@angular/core';
import type { Language } from '../../../i18n/languages';
import { assessCatalogText, assessText, type TextAssessment } from '../domain/text-assessment';

@Injectable({ providedIn: 'root' })
export class TextAssessmentService {
  private readonly cache = new Map<string, TextAssessment>();

  assess(text: string, language: Language = 'en'): TextAssessment {
    return this.cachedAssessment(text, 'custom', language);
  }

  assessCatalog(text: string, language: Language = 'en'): TextAssessment {
    return this.cachedAssessment(text, 'catalog', language);
  }

  private cachedAssessment(
    text: string,
    source: 'custom' | 'catalog',
    language: Language,
  ): TextAssessment {
    // Local previews and the API use the same versioned core. Catalog entries
    // carry their server assessment; custom previews also work without a connection.
    const cacheKey = `${source}:${language}:${text}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const assessment =
      source === 'catalog' ? assessCatalogText(text, language) : assessText(text, language);
    // Bound both entry count and individual key size; assessment itself is not truncated.
    if (text.length <= 10_000) {
      if (this.cache.size >= 128) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(cacheKey, assessment);
    }
    return assessment;
  }
}

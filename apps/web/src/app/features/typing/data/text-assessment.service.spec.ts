import { describe, expect, it } from 'vitest';
import { TextAssessmentService } from './text-assessment.service';

describe('text assessment facade', () => {
  it('reuses a cached assessment but recomputes when the actual text changes', () => {
    const service = new TextAssessmentService();
    const text = 'Read a book in the morning. '.repeat(15);
    const result = service.assess(text);
    expect(service.assess(text)).toBe(result);
    expect(service.assess(text + ' More words.')).not.toBe(result);
    expect(service.assess(text + ' More words.').characterCount).toBe(result.characterCount + 12);
  });

  it('includes the selected keyboard language in its cache key', () => {
    const service = new TextAssessmentService();
    const text = 'Read a book in the morning. '.repeat(15);
    const english = service.assess(text, 'en');
    const french = service.assess(text, 'fr');
    expect(french).not.toBe(english);
    expect(french.profile).toBe('fr-azerty');
    expect(service.assess(text, 'fr')).toBe(french);
  });

  it('bounds retained assessments without changing evicted results', () => {
    const service = new TextAssessmentService();
    const text = 'Read a book in the morning. '.repeat(15);
    const original = service.assess(text);
    for (let index = 0; index < 128; index++) service.assess(text + index);
    const refreshed = service.assess(text);
    expect(refreshed).not.toBe(original);
    expect(refreshed).toEqual(original);
  });

  it('separates short custom validation from trusted catalogue ranking in its cache', () => {
    const service = new TextAssessmentService();
    const text = 'A short catalogue excerpt.';
    expect(service.assess(text).status).toBe('too-short');
    expect(service.assessCatalog(text).status).toBe('rated');
    expect(service.assess(text).status).toBe('too-short');
  });
});

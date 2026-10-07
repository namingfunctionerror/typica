import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import en from './en.json';
import ru from './ru.json';

type Language = 'ru' | 'en';
const STORAGE_KEY = 'typica.language';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly selected = signal<Language>('ru');
  readonly language = this.selected.asReadonly();

  initialize(): void {
    // Two small local dictionaries are bundled so the first render has no missing keys.
    this.translate.setTranslation('en', en);
    this.translate.setTranslation('ru', ru);
    this.translate.addLangs(['ru', 'en']);
    this.translate.setFallbackLang('en');

    let language: Language = 'ru';
    try {
      if (this.document.defaultView?.localStorage.getItem(STORAGE_KEY) === 'en') language = 'en';
    } catch {
      // Storage may be disabled; language switching still works for this visit.
    }
    this.setLanguage(language);
  }

  setLanguage(language: string): void {
    if (language !== 'ru' && language !== 'en') return;
    this.translate.use(language);
    this.selected.set(language);
    this.document.documentElement.lang = language;
    this.title.setTitle(this.translate.instant('app.title'));
    this.meta.updateTag({
      name: 'description',
      content: this.translate.instant('app.description'),
    });
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Persistence is optional; never interrupt an active practice session.
    }
  }
}

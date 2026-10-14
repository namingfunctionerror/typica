import { Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGUAGES, isLanguage, type Language } from '../../i18n/languages';
import { Select } from '../select/select';

@Component({
  selector: 'app-text-language-select',
  imports: [Select, TranslatePipe],
  template: `<app-select
    [inputId]="inputId()"
    [label]="'language.choose' | translate"
    [hint]="'language.choose' | translate"
    [options]="options()"
    [value]="value()"
    [disabled]="disabled()"
    [compactFlag]="true"
    [minPanelWidth]="240"
    (opened)="opened.emit()"
    (valueChange)="choose($event)"
  />`,
  styles: `
    :host {
      display: inline-block;
      flex: 0 0 auto;
    }
  `,
})
export class TextLanguageSelect {
  readonly inputId = input('practice-language');
  readonly value = input.required<Language>();
  readonly availableLanguages = input<readonly Language[]>(LANGUAGES.map(({ code }) => code));
  readonly disabled = input(false);
  readonly opened = output<void>();
  readonly valueChange = output<Language>();
  protected readonly options = computed(() =>
    LANGUAGES.filter((language) => this.availableLanguages().includes(language.code)).map(
      (language) => ({
        value: language.code,
        label: language.name,
        lang: language.locale,
        flag: language.flag,
      }),
    ),
  );

  protected choose(value: string): void {
    if (isLanguage(value) && this.availableLanguages().includes(value))
      this.valueChange.emit(value);
  }
}

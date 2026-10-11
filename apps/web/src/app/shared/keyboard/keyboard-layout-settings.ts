import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { KEYBOARD_LAYOUT_NAMES } from '@typica/typing-core';
import { LANGUAGES } from '../../i18n/languages';
import { AppSettingsStore } from '../../state/app-settings.store';
import { KeyboardLayoutStore } from '../../state/keyboard-layout.store';
import { Select, type SelectOption } from '../select/select';

@Component({
  selector: 'app-keyboard-layout-settings',
  imports: [TranslatePipe, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="summary" data-testid="keyboard-layout-summary">{{ layout.summary() }}</p>
    <div class="fields" [class.compact]="compact()">
      <div>
        <label [for]="idPrefix() + '-language'">{{
          'settings.keyboardLanguage' | translate
        }}</label>
        <app-select
          [inputId]="idPrefix() + '-language'"
          [label]="'settings.keyboardLanguage' | translate"
          [options]="languageOptions()"
          [value]="settings.keyboardLanguage()"
          (valueChange)="settings.setKeyboardLanguage($event)"
        />
      </div>
      <div>
        <label [for]="idPrefix() + '-layout'">{{ 'settings.keyboardLayout' | translate }}</label>
        <app-select
          [inputId]="idPrefix() + '-layout'"
          [label]="'settings.keyboardLayout' | translate"
          [options]="layoutOptions()"
          [value]="layout.layoutPreference()"
          (valueChange)="settings.setKeyboardLayout($event)"
        />
      </div>
    </div>
    @if (!compact()) {
      <p class="description">{{ 'settings.keyboardLayoutDescription' | translate }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      padding-block: 12px;
    }
    .summary {
      margin: 0 0 12px;
      color: var(--success);
      font-size: var(--font-size-12);
      font-weight: 600;
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .fields > div {
      min-width: 0;
    }
    label {
      display: block;
      margin-bottom: 6px;
      font-size: var(--font-size-14);
    }
    .fields.compact {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
    .compact label {
      font-size: var(--font-size-12);
    }
    .description {
      margin: 10px 0 0;
      color: var(--muted);
      font-size: var(--font-size-14);
      line-height: 1.5;
    }
    @media (max-width: 480px) {
      .fields {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class KeyboardLayoutSettings {
  readonly idPrefix = input.required<string>();
  readonly compact = input(false);
  protected readonly settings = inject(AppSettingsStore);
  protected readonly layout = inject(KeyboardLayoutStore);
  private readonly translate = inject(TranslateService);
  protected readonly languageOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return [
      { value: 'auto', label: this.translate.instant('settings.keyboardLanguageAuto') },
      ...LANGUAGES.map(({ code, name, locale }) => ({ value: code, label: name, lang: locale })),
    ];
  });
  protected readonly layoutOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return [
      {
        value: 'auto',
        label: `${this.translate.instant('settings.keyboardLayoutAuto')} · ${KEYBOARD_LAYOUT_NAMES[this.layout.availableLayouts()[0]]}`,
      },
      ...this.layout
        .availableLayouts()
        .map((value) => ({ value, label: KEYBOARD_LAYOUT_NAMES[value] })),
    ];
  });
}

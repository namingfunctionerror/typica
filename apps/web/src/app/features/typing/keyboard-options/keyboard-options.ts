import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { KeyboardLayoutSettings } from '../../../shared/keyboard/keyboard-layout-settings';

@Component({
  selector: 'app-keyboard-options',
  imports: [TranslatePipe, KeyboardLayoutSettings],
  templateUrl: './keyboard-options.html',
  styleUrl: './keyboard-options.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compact]': 'compact()' },
})
export class KeyboardOptions {
  readonly compact = input(true);
  readonly idPrefix = input('keyboard-options');
  protected readonly settings = inject(AppSettingsStore);
  protected readonly platformChoices = ['auto', 'mac', 'windows'] as const;

  protected controlId(name: string): string {
    if (this.idPrefix() === 'settings-keyboard') {
      return name === 'show' ? 'show-keyboard' : `keyboard-${name}`;
    }
    return `${this.idPrefix()}-${name}`;
  }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { KeyboardLayoutSettings } from '../../../shared/keyboard/keyboard-layout-settings';

@Component({
  selector: 'app-keyboard-options',
  imports: [TranslatePipe, KeyboardLayoutSettings],
  templateUrl: './keyboard-options.html',
  styleUrl: './keyboard-options.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeyboardOptions {
  protected readonly settings = inject(AppSettingsStore);
}

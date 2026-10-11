import { Component, input } from '@angular/core';
import type { CaretStyle } from '../../state/app-settings.store';

@Component({
  selector: 'app-caret-preview',
  template: `<span class="sample" aria-hidden="true"
    ><span class="typed">t</span
    ><span
      class="caret"
      [class.line]="caretStyle() === 'line'"
      [class.block]="caretStyle() === 'block'"
      >y</span
    >{{ suffix() }}</span
  >`,
  styleUrl: './caret-preview.scss',
})
export class CaretPreview {
  readonly caretStyle = input.required<CaretStyle>();
  readonly suffix = input('pica');
}

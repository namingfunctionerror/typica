import { Component } from '@angular/core';

@Component({
  selector: 'app-brand',
  host: { 'aria-hidden': 'true' },
  template: `@for (letter of letters; track $index) {
    <span [class.dot]="letter === '.'" [style.--letter-index]="$index">{{ letter }}</span>
  }`,
  styleUrl: './brand.scss',
})
export class Brand {
  protected readonly letters = [...'typica.'];
}

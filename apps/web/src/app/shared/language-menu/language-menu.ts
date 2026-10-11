import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGUAGES, type Language } from '../../i18n/languages';

@Component({
  selector: 'app-language-menu',
  imports: [TranslatePipe],
  templateUrl: './language-menu.html',
  styleUrl: './language-menu.scss',
})
export class LanguageMenu {
  readonly value = input.required<Language>();
  readonly valueChange = output<Language>();
  readonly tabOut = output<void>();
  readonly availableLanguages = input<readonly Language[]>(LANGUAGES.map(({ code }) => code));
  protected readonly languages = computed(() =>
    LANGUAGES.filter(({ code }) => this.availableLanguages().includes(code)),
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const buttons = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
    );
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    let next: number;
    switch (event.key) {
      case 'Tab':
        this.tabOut.emit();
        return;
      case 'ArrowDown':
        next = (current + 1) % buttons.length;
        break;
      case 'ArrowUp':
        next = (current - 1 + buttons.length) % buttons.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  }
}

import {
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FlagFade } from '../flag-fade/flag-fade';
import { Tooltip } from '../tooltip/tooltip';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  lang?: string;
  flag?: string;
  sampleFontFamily?: string;
  status?: 'completed' | 'started';
  statusLabel?: string;
}

@Component({
  selector: 'app-select',
  imports: [Tooltip, FlagFade],
  templateUrl: './select.html',
  styleUrl: './select.scss',
  host: {
    '[class.compact-flag]': 'compactFlag()',
    '(document:pointerdown)': 'onOutsidePointer($event)',
    '(document:focusin)': 'onOutsideFocus($event)',
    '(window:resize)': 'positionPanel()',
  },
})
export class Select {
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption[]>();
  readonly value = input('');
  readonly hint = input('');
  readonly disabled = input(false);
  readonly compactFlag = input(false);
  readonly minPanelWidth = input(0);
  readonly opened = output<void>();
  readonly valueChange = output<string>();

  protected readonly isOpen = signal(false);
  protected readonly activeIndex = signal(-1);
  protected readonly selected = computed(() =>
    this.options().find((option) => option.value === this.value()),
  );
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');
  private search = '';
  private lastSearchAt = 0;

  constructor() {
    effect((onCleanup) => {
      if (!this.isOpen()) return;
      const onScroll = (event: Event) => {
        if (event.target !== this.panel().nativeElement) this.positionPanel();
      };
      this.document.addEventListener('scroll', onScroll, true);
      onCleanup(() => this.document.removeEventListener('scroll', onScroll, true));
    });
  }

  protected toggle(): void {
    if (this.isOpen()) this.close();
    else this.open();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (this.disabled() || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (!this.isOpen()) this.open();
        else this.moveActive(event.key === 'ArrowDown' ? 1 : -1);
        break;
      }
      case 'Home':
      case 'End': {
        event.preventDefault();
        if (!this.isOpen()) this.open();
        const indices = this.enabledIndices();
        this.setActive(event.key === 'Home' ? indices[0] : indices.at(-1));
        break;
      }
      case 'Enter':
      case ' ': {
        event.preventDefault();
        if (event.key === ' ' && this.search && Date.now() - this.lastSearchAt <= 600) {
          this.findOption(event.key);
        } else if (this.isOpen()) this.choose(this.activeIndex());
        else this.open();
        break;
      }
      case 'Escape':
        if (this.isOpen()) {
          event.preventDefault();
          event.stopPropagation();
          this.close();
        }
        break;
      case 'Tab':
        this.close();
        break;
      default:
        if (event.key.length === 1) {
          event.preventDefault();
          this.findOption(event.key);
        }
    }
  }

  protected choose(index: number): void {
    const option = this.options()[index];
    if (!option || option.disabled) return;
    this.close();
    if (option.value !== this.value()) this.valueChange.emit(option.value);
  }

  protected onToggle(event: Event): void {
    if ((event as ToggleEvent).newState === 'closed') this.isOpen.set(false);
  }

  protected onOutsidePointer(event: PointerEvent): void {
    if (this.isOpen() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected onOutsideFocus(event: FocusEvent): void {
    if (this.isOpen() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected positionPanel(): void {
    if (!this.isOpen()) return;
    const trigger = this.trigger().nativeElement.getBoundingClientRect();
    const viewport = this.document.defaultView;
    if (!viewport) return;
    const margin = 8;
    const gap = 6;
    const availableBelow = viewport.innerHeight - trigger.bottom - margin - gap;
    const availableAbove = trigger.top - margin - gap;
    const below = availableBelow >= Math.min(240, availableAbove);
    const maxHeight = Math.max(0, Math.min(280, below ? availableBelow : availableAbove));
    const width = Math.min(
      Math.max(trigger.width, this.minPanelWidth()),
      viewport.innerWidth - margin * 2,
    );
    const panel = this.panel().nativeElement;
    panel.style.width = `${width}px`;
    panel.style.maxHeight = `${maxHeight}px`;
    panel.style.left = `${Math.max(margin, Math.min(trigger.left, viewport.innerWidth - width - margin))}px`;
    panel.style.top = below
      ? `${trigger.bottom + gap}px`
      : `${Math.max(margin, trigger.top - gap - Math.min(panel.scrollHeight + 2, maxHeight))}px`;
  }

  private open(): void {
    if (this.disabled() || !this.enabledIndices().length) return;
    this.search = '';
    const selectedIndex = this.options().findIndex(
      (option) => option.value === this.value() && !option.disabled,
    );
    this.activeIndex.set(selectedIndex >= 0 ? selectedIndex : this.enabledIndices()[0]);
    this.isOpen.set(true);
    this.panel().nativeElement.showPopover();
    this.positionPanel();
    this.scrollActiveIntoView();
    this.opened.emit();
  }

  private close(): void {
    if (!this.isOpen()) return;
    this.panel().nativeElement.hidePopover();
    this.isOpen.set(false);
    this.search = '';
  }

  private enabledIndices(): number[] {
    return this.options().flatMap((option, index) => (option.disabled ? [] : [index]));
  }

  private moveActive(direction: number): void {
    const indices = this.enabledIndices();
    const current = indices.indexOf(this.activeIndex());
    this.setActive(indices[(current + direction + indices.length) % indices.length]);
  }

  private setActive(index: number | undefined): void {
    if (index === undefined) return;
    this.activeIndex.set(index);
    this.scrollActiveIntoView();
  }

  private scrollActiveIntoView(): void {
    const panel = this.panel().nativeElement;
    const option = panel.children[this.activeIndex()] as HTMLElement | undefined;
    if (!option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < panel.scrollTop) panel.scrollTop = top;
    else if (bottom > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = bottom - panel.clientHeight;
    }
  }

  private findOption(character: string): void {
    if (!this.isOpen()) this.open();
    const now = Date.now();
    this.search = now - this.lastSearchAt > 600 ? character : this.search + character;
    this.lastSearchAt = now;
    const query = this.search.toLocaleLowerCase();
    const repeated = [...query].every((letter) => letter === query[0]);
    const prefix = repeated ? query[0] : query;
    const indices = this.enabledIndices();
    const current = indices.indexOf(this.activeIndex());
    const offset = repeated ? 1 : 0;
    for (let step = offset; step < indices.length + offset; step++) {
      const index = indices[(current + step + indices.length) % indices.length];
      if (this.options()[index].label.toLocaleLowerCase().startsWith(prefix)) {
        this.setActive(index);
        return;
      }
    }
  }
}

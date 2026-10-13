import {
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { segmentText } from '@typica/typing-core';

const FIRST_CHARACTER_DELAY_MS = 400;
const CHARACTER_DELAY_MS = 220;

@Component({
  selector: 'app-home-heading',
  templateUrl: './home-heading.html',
  styleUrl: './home-heading.scss',
})
export class HomeHeading {
  readonly heading = input.required<string>();
  readonly name = input<string | null>(null);
  readonly userKey = input<string | null>(null);
  protected readonly characters = computed(() => segmentText(this.name() ?? ''));
  protected readonly fullHeading = computed(() =>
    this.name() ? `${this.heading()}, ${this.name()}` : this.heading(),
  );
  protected readonly revealed = signal(0);
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly reducedMotion = signal(this.media?.matches ?? true);

  constructor() {
    const preferenceChanged = () => this.reducedMotion.set(this.media?.matches ?? true);
    this.media?.addEventListener('change', preferenceChanged);
    inject(DestroyRef).onDestroy(() =>
      this.media?.removeEventListener('change', preferenceChanged),
    );

    effect((onCleanup) => {
      // Read identity and localized wording as well as the name: each new
      // greeting starts its own animation, with no timer left from the previous one.
      this.userKey();
      this.heading();
      const characters = this.characters();
      if (this.reducedMotion() || !characters.length) {
        this.revealed.set(characters.length);
        return;
      }
      this.revealed.set(0);
      let count = 0;
      let timer: ReturnType<typeof setTimeout>;
      const typeNext = () => {
        this.revealed.set(++count);
        if (count < characters.length) timer = setTimeout(typeNext, CHARACTER_DELAY_MS);
      };
      timer = setTimeout(typeNext, FIRST_CHARACTER_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}

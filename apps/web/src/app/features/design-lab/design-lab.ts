import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { DESIGN_DIRECTIONS } from './design-directions';
import { NEO_THEMES } from './neo-themes';
import { COLOR_THEMES } from './color-themes';

const THEMES = { ...NEO_THEMES, ...COLOR_THEMES };
const ROOT = '/__dev/designs/';
const SCREENS = [
  { id: 'practice', label: 'Тренировка', path: '/ru/practice/' },
  { id: 'home', label: 'Главная', path: '/ru/' },
  { id: 'test', label: 'Тест', path: '/ru/test/' },
  { id: 'history', label: 'История', path: '/ru/history/' },
  { id: 'results', label: 'Результаты', path: '/__dev/results' },
  { id: 'account', label: 'Аккаунт', path: '/ru/account/' },
] as const;

// The frame runs the existing application, including real typing, dialogs and navigation.
// Its appearance is changed only while this development preview is mounted.
const COMMON = `
html[data-design] { color-scheme: light; }
html[data-design] .appearance-button,
html[data-design] app-results-preview .theme-button { display: none; }
html[data-design] :is(button,a,input,textarea,summary,[tabindex]):focus-visible {
  outline: 3px solid var(--accent); outline-offset: 4px;
}
html[data-design] button:disabled { cursor: default; }
html[data-design] dialog::backdrop { background: rgb(30 25 20 / .28); backdrop-filter: blur(7px); }
@media (prefers-reduced-motion: reduce) {
  html[data-design] *, html[data-design] *::before, html[data-design] *::after {
    animation-duration: .01ms !important; transition-duration: .01ms !important;
  }
}`;

@Component({
  selector: 'app-design-lab',
  templateUrl: './design-lab.html',
  styleUrl: './design-lab.scss',
})
export class DesignLab {
  private readonly document = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('preview');
  private removeFrameListeners: (() => void) | undefined;
  private frameVisit = 0;
  readonly directions = DESIGN_DIRECTIONS;
  readonly screens = SCREENS;
  readonly selectedId = signal(this.readDirection());
  readonly selected = computed(
    () => this.directions.find((item) => item.id === this.selectedId()) ?? null,
  );
  readonly activeScreen = signal<string>('practice');
  readonly original = signal(false);
  readonly showDetails = signal(false);
  readonly frameReady = signal(false);
  readonly frameError = signal(false);
  private readonly requestedPath = signal('/ru/practice/');
  readonly frameUrl = computed(() =>
    this.sanitizer.bypassSecurityTrustResourceUrl(this.requestedPath()),
  );

  constructor() {
    this.document.title = 'Typica · Лаборатория дизайна';
    const onPop = () => {
      this.selectedId.set(this.readDirection());
      this.original.set(false);
      if (this.selectedId()) this.applyTheme();
      else this.clearFrame();
    };
    this.document.defaultView?.addEventListener('popstate', onPop);
    inject(DestroyRef).onDestroy(() => {
      this.document.defaultView?.removeEventListener('popstate', onPop);
      this.removeFrameListeners?.();
    });
  }

  select(event: MouseEvent, id: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.changeDirection(id);
  }

  changeDirection(id: string): void {
    if (!this.directions.some((item) => item.id === id)) return;
    this.document.defaultView?.history.pushState(null, '', `${ROOT}${id}/`);
    this.selectedId.set(id);
    this.original.set(false);
    this.applyTheme();
  }

  gallery(event: MouseEvent): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.document.defaultView?.history.pushState(null, '', ROOT);
    this.selectedId.set(null);
    this.clearFrame();
  }

  setScreen(id: string): void {
    if (id === this.activeScreen()) return;
    const screen = this.screens.find((item) => item.id === id);
    if (!screen) return;
    this.activeScreen.set(id);
    this.requestedPath.set(`${screen.path}?design-lab=${++this.frameVisit}`);
    this.frameReady.set(false);
    this.frameError.set(false);
  }

  compare(): void {
    this.original.update((value) => !value);
    this.applyTheme();
  }

  toggleDetails(): void {
    this.showDetails.update((value) => !value);
  }

  onFrameLoad(): void {
    this.frameReady.set(true);
    this.applyTheme();
    this.removeFrameListeners?.();
    const doc = this.frame()?.nativeElement.contentDocument;
    const window = doc?.defaultView;
    if (!doc || !window) return;
    // Keep the screen tabs in sync with navigation performed inside the live app.
    const synchronize = () => {
      const page = doc.location.pathname.replace(/\/$/, '').split('/').pop();
      this.activeScreen.set(this.screens.some((item) => item.id === page) ? page! : 'home');
    };
    const history = window.history;
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    // Replays can navigate after a catalog request finishes, so follow the actual
    // history changes rather than the click that initiated an asynchronous action.
    const pushState: History['pushState'] = (...args) => {
      originalPush.apply(history, args);
      synchronize();
    };
    const replaceState: History['replaceState'] = (...args) => {
      originalReplace.apply(history, args);
      synchronize();
    };
    history.pushState = pushState;
    history.replaceState = replaceState;
    window.addEventListener('popstate', synchronize);
    this.removeFrameListeners = () => {
      if (history.pushState === pushState) history.pushState = originalPush;
      if (history.replaceState === replaceState) history.replaceState = originalReplace;
      window.removeEventListener('popstate', synchronize);
    };
    synchronize();
  }

  private readDirection(): string | null {
    const id = this.document.location.pathname.slice(ROOT.length).split('/')[0];
    return DESIGN_DIRECTIONS.some((item) => item.id === id) ? id : null;
  }

  private clearFrame(): void {
    this.removeFrameListeners?.();
    this.removeFrameListeners = undefined;
    this.frameReady.set(false);
    this.frameError.set(false);
  }

  private applyTheme(): void {
    const doc = this.frame()?.nativeElement.contentDocument;
    if (!doc?.documentElement || !this.selected()) return;
    let style = doc.getElementById('typica-design-preview') as HTMLStyleElement | null;
    if (this.original()) {
      doc.documentElement.removeAttribute('data-design');
      style?.remove();
      return;
    }
    const theme = THEMES[this.selectedId()!];
    if (!theme) {
      this.frameError.set(true);
      return;
    }
    doc.documentElement.dataset['design'] = this.selectedId()!;
    if (!style) {
      style = doc.createElement('style');
      style.id = 'typica-design-preview';
      doc.head.appendChild(style);
    }
    style.textContent = COMMON + theme;
    this.frameError.set(false);
  }
}

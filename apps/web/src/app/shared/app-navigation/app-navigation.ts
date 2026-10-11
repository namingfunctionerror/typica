import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGUAGES, languageMetadata, type Language } from '../../i18n/languages';
import { AppSettingsStore } from '../../state/app-settings.store';
import { Brand } from '../brand/brand';
import { LanguageMenu } from '../language-menu/language-menu';
import { Popover } from '../popover/popover';
import { Tooltip } from '../tooltip/tooltip';
import { RouteService } from '../../routing/route.service';
import { localeFor } from '../../routing/site-routes';
import { NavigationMotion } from './navigation-motion.service';
import { FlagFade } from '../flag-fade/flag-fade';
import { AuthService } from '../../features/auth/auth.service';

export type AppSection = 'home' | 'practice' | 'timed' | 'history' | 'account';
let nextStopwatchMask = 0;

@Component({
  selector: 'app-navigation',
  imports: [TranslatePipe, Brand, LanguageMenu, Popover, Tooltip, FlagFade],
  templateUrl: './app-navigation.html',
  styleUrl: './app-navigation.scss',
})
export class AppNavigation {
  readonly active = input.required<AppSection>();
  readonly language = input.required<Language>();
  readonly availableLanguages = input<readonly Language[]>(LANGUAGES.map(({ code }) => code));
  readonly preferencesLocked = input(false);
  readonly navigate = output<AppSection>();
  readonly languageOpened = output<void>();
  readonly languageChange = output<Language>();
  readonly settingsRequested = output<void>();
  protected readonly stopwatchMaskId = `stopwatch-cap-mask-${++nextStopwatchMask}`;
  protected readonly settings = inject(AppSettingsStore);
  protected readonly routes = inject(RouteService);
  protected readonly auth = inject(AuthService);
  protected readonly accountLabel = computed(
    () => localeFor(this.settings.language()).pages.account.heading,
  );
  protected readonly languageInfo = computed(() => languageMetadata(this.language()));
  protected readonly languageCode = computed(() => this.language().split('-')[0]);
  private readonly motion = inject(NavigationMotion);
  private readonly document = inject(DOCUMENT);
  private heldPointer: number | undefined;
  private heldKey: string | undefined;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const cancel = () => this.cancelStopwatch();
    this.document.defaultView?.addEventListener('blur', cancel);
    inject(DestroyRef).onDestroy(() => {
      this.cancelStopwatch();
      this.document.defaultView?.removeEventListener('blur', cancel);
    });
    afterRenderEffect((onCleanup) => {
      const animations = this.motion.attach(this.host);
      onCleanup(() => animations.forEach((animation) => animation.cancel()));
    });
  }

  private readonly languagePopover = viewChild.required<Popover>('languagePopover');

  closeOverlays(): void {
    this.languagePopover().close(false);
  }

  protected sectionPath(section: AppSection): string {
    return this.routes.path(section === 'timed' ? 'test' : section);
  }

  protected selectSection(event: MouseEvent, section: AppSection): void {
    if (section === 'account' && this.auth.accountsEnabled() !== true) {
      this.blockUnavailableAccount(event);
      return;
    }
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    if (section === 'practice' || section === 'timed' || section === 'history')
      this.motion.play(section);
    this.closeOverlays();
    this.routes.follow(event, section === 'timed' ? 'test' : section);
  }

  protected blockUnavailableAccount(event: Event): void {
    if (this.auth.accountsEnabled() === true) return;
    if (event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
  }

  protected stopwatchPointerDown(event: PointerEvent): void {
    if (
      event.button !== 0 ||
      event.isPrimary === false ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    this.cancelStopwatch();
    this.heldPointer = event.pointerId;
    this.motion.pressStopwatch();
  }

  protected stopwatchPointerUp(event: PointerEvent): void {
    if (event.pointerId === this.heldPointer) this.cancelStopwatch();
  }

  protected stopwatchKeyDown(event: KeyboardEvent): void {
    if (
      !['Enter', ' '].includes(event.key) ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (event.repeat || this.heldKey) return;
    this.cancelStopwatch();
    this.heldKey = event.key;
    this.motion.pressStopwatch();
  }

  protected stopwatchKeyUp(event: KeyboardEvent): void {
    if (event.key !== this.heldKey) return;
    event.preventDefault();
    this.cancelStopwatch();
    (event.currentTarget as HTMLAnchorElement).click();
  }

  protected cancelStopwatch(): void {
    if (this.heldPointer === undefined && this.heldKey === undefined) return;
    this.heldPointer = undefined;
    this.heldKey = undefined;
    this.motion.releaseStopwatch();
  }

  protected toggleTheme(): void {
    const theme = this.settings.theme() === 'light' ? 'dark' : 'light';
    this.motion.play('theme', theme);
    this.settings.toggleTheme();
  }

  protected openSettings(): void {
    this.motion.play('settings');
    this.settingsRequested.emit();
  }

  protected toggleLanguages(): void {
    if (!this.languagePopover().isOpen()) this.languageOpened.emit();
    this.languagePopover().toggle();
  }

  protected selectLanguage(language: Language): void {
    this.languagePopover().close();
    this.languageChange.emit(language);
  }
}

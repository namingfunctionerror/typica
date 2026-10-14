import {
  afterRenderEffect,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Keyboard } from '../../../shared/keyboard/keyboard';
import { KeyboardOptions } from '../keyboard-options/keyboard-options';
import { KeyboardLayoutStore } from '../../../state/keyboard-layout.store';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { CaretPreview } from '../../../shared/caret-preview/caret-preview';
import { Select, type SelectOption } from '../../../shared/select/select';
import { PRACTICE_FONTS, practiceFontFamily } from '../../../state/practice-fonts';
import { DialogBackdrop } from '../../../shared/dialog-backdrop/dialog-backdrop';
import { LANGUAGES, isLanguage } from '../../../i18n/languages';
import { RouteService } from '../../../routing/route.service';
import { ErrorDemo } from './error-demo/error-demo';
import { MetricDemo } from './metric-demo/metric-demo';
import { KeyboardPreviewDialog } from './keyboard-preview-dialog/keyboard-preview-dialog';
import type { KeyboardPlatform } from '../../../state/keyboard-platform';
import { RangeSlider } from '../../../shared/range-slider/range-slider';
import { NavigationMotion } from '../../../shared/app-navigation/navigation-motion.service';

@Component({
  selector: 'app-settings-panel',
  imports: [
    TranslatePipe,
    CaretPreview,
    Select,
    DialogBackdrop,
    Keyboard,
    KeyboardOptions,
    ErrorDemo,
    MetricDemo,
    KeyboardPreviewDialog,
    RangeSlider,
  ],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss',
})
export class SettingsPanel {
  readonly closeOnBackdrop = input(true);
  readonly closed = output<void>();
  protected readonly settings = inject(AppSettingsStore);
  private readonly routes = inject(RouteService);
  private readonly navigationMotion = inject(NavigationMotion);
  protected readonly layout = inject(KeyboardLayoutStore);
  protected readonly platformChoices = ['auto', 'mac', 'windows'] as const;
  protected readonly colorChoices = ['plain', 'fingers'] as const;
  protected readonly sections = ['typing', 'keyboard', 'appearance', 'metrics'] as const;
  protected readonly selectedSection = signal<(typeof this.sections)[number]>('typing');
  protected readonly previewsVisible = signal(false);
  protected readonly retiringSection = signal<(typeof this.sections)[number] | null>(null);
  protected readonly expandedPreview = signal<{
    platform: KeyboardPlatform;
    source: HTMLElement;
  } | null>(null);
  private readonly translate = inject(TranslateService);
  protected readonly languageOptions: SelectOption[] = LANGUAGES.map(
    ({ code, name, flag, locale }) => ({
      value: code,
      label: name,
      flag,
      lang: locale,
    }),
  );
  protected readonly fontFamily = computed(() => practiceFontFamily(this.settings.fontFamily()));
  protected readonly fontOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return PRACTICE_FONTS.map((font) => ({
      value: font.id,
      label: font.id === 'system' ? this.translate.instant('settings.fontSystem') : font.label,
      sampleFontFamily: font.family,
    }));
  });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly contentAnimations = new Set<Animation>();
  private transitionRevision = 0;
  private pendingTransition?: { height: number; offset: number };
  private motionQuery?: MediaQueryList;
  private readonly onMotionChange = (event: MediaQueryListEvent) => {
    if (event.matches) this.cancelContentTransition();
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancelContentTransition();
      this.motionQuery?.removeEventListener('change', this.onMotionChange);
    });
    afterRenderEffect(() => {
      const section = this.selectedSection();
      const visible = this.previewsVisible();
      const enabled = this.settings.pageTransitions();
      const retiring = this.retiringSection();
      untracked(() => {
        if (!this.motionQuery) {
          this.motionQuery = this.dialog().nativeElement.ownerDocument.defaultView?.matchMedia?.(
            '(prefers-reduced-motion: reduce)',
          );
          this.motionQuery?.addEventListener('change', this.onMotionChange);
        }
        if (!visible || !enabled || this.motionQuery?.matches) {
          this.cancelContentTransition();
          return;
        }
        const pending = this.pendingTransition;
        if (!pending) {
          if (!retiring) this.cancelContentTransition();
          return;
        }
        this.pendingTransition = undefined;
        const content = this.content().nativeElement;
        const incoming = content.querySelector<HTMLElement>(`#settings-panel-${section}`);
        const outgoing = content.querySelector<HTMLElement>('.retiring');
        if (!incoming?.animate || !outgoing?.animate) {
          this.cancelContentTransition();
          return;
        }
        const options = {
          duration: 400,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          fill: 'both' as const,
        };
        const animations = [
          outgoing.animate(
            [
              { transform: 'translateX(0)', opacity: 1 },
              { transform: `translateX(${-pending.offset}px)`, opacity: 0 },
            ],
            options,
          ),
          incoming.animate(
            [
              { transform: `translateX(${pending.offset}px)`, opacity: 0 },
              { transform: 'translateX(0)', opacity: 1 },
            ],
            options,
          ),
          content.animate(
            [{ height: `${pending.height}px` }, { height: `${content.offsetHeight}px` }],
            options,
          ),
        ];
        for (const animation of animations) this.contentAnimations.add(animation);
        const revision = this.transitionRevision;
        void Promise.all(animations.map((animation) => animation.finished)).then(
          () => {
            if (revision === this.transitionRevision) this.retiringSection.set(null);
          },
          () => {},
        );
      });
    });
  }

  open(): void {
    this.cancelContentTransition();
    this.previewsVisible.set(true);
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.focus();
  }

  protected selectSection(section: (typeof this.sections)[number]): void {
    const previous = this.selectedSection();
    if (section === previous) return;
    const height = this.content().nativeElement.getBoundingClientRect().height;
    this.cancelContentTransition();
    const dialog = this.dialog().nativeElement;
    // Keep the original panel briefly: cloning it would duplicate radio groups and keyboard SVGs.
    if (this.previewsVisible() && this.settings.pageTransitions() && !this.motionQuery?.matches) {
      this.pendingTransition = {
        height,
        offset: this.sections.indexOf(section) > this.sections.indexOf(previous) ? 24 : -24,
      };
      this.retiringSection.set(previous);
    }
    dialog
      .querySelectorAll<HTMLElement>(`#settings-panel-${previous} [popover]`)
      .forEach((popover) => popover.hidePopover());
    this.expandedPreview.set(null);
    this.selectedSection.set(section);
    dialog
      .querySelector<HTMLButtonElement>(`#settings-tab-${section}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private cancelContentTransition(): void {
    this.transitionRevision++;
    this.pendingTransition = undefined;
    for (const animation of this.contentAnimations) animation.cancel();
    this.contentAnimations.clear();
    this.retiringSection.set(null);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const current = this.sections.indexOf(this.selectedSection());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % this.sections.length;
        break;
      case 'ArrowLeft':
        next = (current + this.sections.length - 1) % this.sections.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = this.sections.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.selectSection(this.sections[next]);
    this.dialog()
      .nativeElement.querySelector<HTMLButtonElement>(`#settings-tab-${this.sections[next]}`)
      ?.focus();
  }

  protected focusKeyboardControl(control: 'platform' | 'colors'): void {
    const selector =
      control === 'platform'
        ? 'app-keyboard-options input[name="settings-keyboard-platform"]:checked'
        : '#keyboard-colors';
    const input = this.dialog().nativeElement.querySelector<HTMLInputElement>(selector);
    input?.scrollIntoView({ block: 'center', inline: 'nearest' });
    input?.focus({ preventScroll: true });
  }

  protected changeInterfaceLanguage(language: string): void {
    if (!isLanguage(language)) return;
    this.cancelContentTransition();
    const page = this.routes.current().page;
    this.routes.navigate(page === 'not-found' ? 'home' : page, language);
  }

  protected close(): void {
    this.cancelContentTransition();
    this.dialog().nativeElement.close();
  }

  protected onClosed(): void {
    this.cancelContentTransition();
    this.navigationMotion.closeSettings();
    this.expandedPreview.set(null);
    this.previewsVisible.set(false);
    this.closed.emit();
  }

  protected expandKeyboard(platform: 'auto' | KeyboardPlatform, source: HTMLElement): void {
    this.expandedPreview.set({
      platform: platform === 'auto' ? this.layout.detectedPlatform : platform,
      source,
    });
  }
}

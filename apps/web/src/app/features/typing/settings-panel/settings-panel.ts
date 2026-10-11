import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Keyboard } from '../../../shared/keyboard/keyboard';
import { KeyboardLayoutSettings } from '../../../shared/keyboard/keyboard-layout-settings';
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
    KeyboardLayoutSettings,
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
  protected readonly previewsVisible = signal(false);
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

  open(): void {
    this.previewsVisible.set(true);
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected changeInterfaceLanguage(language: string): void {
    if (!isLanguage(language)) return;
    const page = this.routes.current().page;
    this.routes.navigate(page === 'not-found' ? 'home' : page, language);
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClosed(): void {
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

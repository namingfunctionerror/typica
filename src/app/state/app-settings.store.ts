import { computed, DOCUMENT, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { TranslateService } from '@ngx-translate/core';
import en from '../i18n/en.json';
import ru from '../i18n/ru.json';

export type Language = 'ru' | 'en';
export type SpeedUnit = 'cpm' | 'wpm';
export type ProgressUnit = 'characters' | 'words';
export type CaretStyle = 'underline' | 'block';
export type ErrorDisplay = 'count' | 'percentage';
const LANGUAGE_STORAGE_KEY = 'typica.language';
const SETTINGS_STORAGE_KEY = 'typica.settings';

interface PracticeSettings {
  fontSize: number;
  showTime: boolean;
  showSpeed: boolean;
  showErrors: boolean;
  showProgress: boolean;
  speedUnit: SpeedUnit;
  progressUnit: ProgressUnit;
  caretStyle: CaretStyle;
  errorDisplay: ErrorDisplay;
  stopOnError: boolean;
  mergeErrors: boolean;
}

const DEFAULT_SETTINGS: PracticeSettings = {
  fontSize: 16,
  showTime: true,
  showSpeed: true,
  showErrors: true,
  showProgress: true,
  speedUnit: 'cpm',
  progressUnit: 'characters',
  caretStyle: 'underline',
  errorDisplay: 'count',
  stopOnError: true,
  mergeErrors: true,
};

function isFontSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 14 && value <= 32;
}

function restoreSettings(value: unknown): PracticeSettings {
  const settings = { ...DEFAULT_SETTINGS };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return settings;
  const saved = value as Record<string, unknown>;
  if (isFontSize(saved['fontSize'])) settings.fontSize = saved['fontSize'];
  for (const key of [
    'showTime',
    'showSpeed',
    'showErrors',
    'showProgress',
    'stopOnError',
    'mergeErrors',
  ] as const) {
    if (typeof saved[key] === 'boolean') settings[key] = saved[key];
  }
  if (saved['speedUnit'] === 'cpm' || saved['speedUnit'] === 'wpm') {
    settings.speedUnit = saved['speedUnit'];
  }
  if (saved['progressUnit'] === 'characters' || saved['progressUnit'] === 'words') {
    settings.progressUnit = saved['progressUnit'];
  }
  if (saved['caretStyle'] === 'underline' || saved['caretStyle'] === 'block') {
    settings.caretStyle = saved['caretStyle'];
  }
  if (saved['errorDisplay'] === 'count' || saved['errorDisplay'] === 'percentage') {
    settings.errorDisplay = saved['errorDisplay'];
  }
  return settings;
}

// Only preferences shared across screens belong here; never the active exercise.
export const AppSettingsStore = signalStore(
  { providedIn: 'root' },
  withState({ language: 'en' as Language, ...DEFAULT_SETTINGS }),
  withComputed((store) => ({ textLanguage: computed(() => store.language()) })),
  withMethods((store) => {
    const translate = inject(TranslateService);
    const document = inject(DOCUMENT);
    const title = inject(Title);
    const meta = inject(Meta);

    function saveSettings(change: Partial<PracticeSettings>): void {
      patchState(store, change);
      const settings: PracticeSettings = {
        fontSize: store.fontSize(),
        showTime: store.showTime(),
        showSpeed: store.showSpeed(),
        showErrors: store.showErrors(),
        showProgress: store.showProgress(),
        speedUnit: store.speedUnit(),
        progressUnit: store.progressUnit(),
        caretStyle: store.caretStyle(),
        errorDisplay: store.errorDisplay(),
        stopOnError: store.stopOnError(),
        mergeErrors: store.mergeErrors(),
      };
      try {
        document.defaultView?.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // Persistence is optional; never interrupt an active practice session.
      }
    }

    function setLanguage(language: string): void {
      if (language !== 'ru' && language !== 'en') return;
      translate.use(language);
      patchState(store, { language });
      document.documentElement.lang = language;
      title.setTitle(translate.instant('app.title'));
      meta.updateTag({ name: 'description', content: translate.instant('app.description') });
      try {
        document.defaultView?.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      } catch {
        // Persistence is optional; never interrupt an active practice session.
      }
    }

    return {
      initialize(): void {
        // Bundled dictionaries make the first render independent of network requests.
        translate.setTranslation('en', en);
        translate.setTranslation('ru', ru);
        translate.addLangs(['ru', 'en']);
        translate.setFallbackLang('en');
        let language: Language = 'en';
        try {
          const savedLanguage = document.defaultView?.localStorage.getItem(LANGUAGE_STORAGE_KEY);
          if (savedLanguage === 'en' || savedLanguage === 'ru') language = savedLanguage;
        } catch {
          // Storage may be disabled; switching still works for this visit.
        }
        let settings = { ...DEFAULT_SETTINGS };
        try {
          const saved = document.defaultView?.localStorage.getItem(SETTINGS_STORAGE_KEY);
          if (saved) settings = restoreSettings(JSON.parse(saved));
        } catch {
          // Ignore malformed or inaccessible preferences and use the defaults.
        }
        // Persist the validated shape to discard removed preferences such as textLanguage.
        saveSettings(settings);
        setLanguage(language);
      },
      setLanguage,
      resetToDefaults(): void {
        saveSettings(DEFAULT_SETTINGS);
        setLanguage('en');
      },
      setFontSize(fontSize: number): void {
        if (isFontSize(fontSize)) saveSettings({ fontSize });
      },
      setShowTime(showTime: boolean): void {
        if (typeof showTime === 'boolean') saveSettings({ showTime });
      },
      setShowSpeed(showSpeed: boolean): void {
        if (typeof showSpeed === 'boolean') saveSettings({ showSpeed });
      },
      setShowErrors(showErrors: boolean): void {
        if (typeof showErrors === 'boolean') saveSettings({ showErrors });
      },
      setShowProgress(showProgress: boolean): void {
        if (typeof showProgress === 'boolean') saveSettings({ showProgress });
      },
      setSpeedUnit(speedUnit: string): void {
        if (speedUnit === 'cpm' || speedUnit === 'wpm') saveSettings({ speedUnit });
      },
      setProgressUnit(progressUnit: string): void {
        if (progressUnit === 'characters' || progressUnit === 'words')
          saveSettings({ progressUnit });
      },
      setCaretStyle(caretStyle: string): void {
        if (caretStyle === 'underline' || caretStyle === 'block') saveSettings({ caretStyle });
      },
      setErrorDisplay(errorDisplay: string): void {
        if (errorDisplay === 'count' || errorDisplay === 'percentage')
          saveSettings({ errorDisplay });
      },
      setStopOnError(stopOnError: boolean): void {
        if (typeof stopOnError === 'boolean') saveSettings({ stopOnError });
      },
      setMergeErrors(mergeErrors: boolean): void {
        if (typeof mergeErrors === 'boolean') saveSettings({ mergeErrors });
      },
    };
  }),
);

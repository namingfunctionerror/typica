import { DOCUMENT, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { TranslateService } from '@ngx-translate/core';
import en from '../i18n/en.json';
import ru from '../i18n/ru.json';
import es from '../i18n/es.json';
import pt from '../i18n/pt.json';
import ptPT from '../i18n/pt-PT.json';
import it from '../i18n/it.json';
import de from '../i18n/de.json';
import fr from '../i18n/fr.json';
import { isLanguage, languageMetadata, LANGUAGES, type Language } from '../i18n/languages';
import { parseRoute } from '../routing/site-routes';
import { isKeyboardPlatformPreference, type KeyboardPlatformPreference } from './keyboard-platform';
import { isPracticeFont, type PracticeFont } from './practice-fonts';
import { isKeyboardLayoutPreference, type KeyboardLayoutPreference } from '@typica/typing-core';

export type { Language } from '../i18n/languages';
export type Theme = 'light' | 'dark';
export type SpeedUnit = 'cpm' | 'wpm';
export type ProgressUnit = 'characters' | 'words';
export type CaretStyle = 'line' | 'underline' | 'block';
export type ErrorDisplay = 'count' | 'percentage';
export type KeyboardColorMode = 'plain' | 'fingers';
export type KeyboardLanguagePreference = 'auto' | Language;
const LANGUAGE_STORAGE_KEY = 'typica.language';
const TEXT_LANGUAGE_STORAGE_KEY = 'typica.textLanguage';
const THEME_STORAGE_KEY = 'typica.theme';
const SETTINGS_STORAGE_KEY = 'typica.settings';

interface PracticeSettings {
  pageTransitions: boolean;
  fontFamily: PracticeFont;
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
  showKeyboard: boolean;
  keyboardColorMode: KeyboardColorMode;
  keyboardPlatform: KeyboardPlatformPreference;
  keyboardLanguage: KeyboardLanguagePreference;
  keyboardLayout: KeyboardLayoutPreference;
  keyboardNumpad: boolean;
  keyboardFunctionRow: boolean;
  keyboardGuidance: boolean;
  recoverPauseTime: boolean;
}

const DEFAULT_SETTINGS: PracticeSettings = {
  pageTransitions: true,
  fontFamily: 'system',
  fontSize: 28,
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
  showKeyboard: true,
  keyboardColorMode: 'plain',
  keyboardPlatform: 'auto',
  keyboardLanguage: 'auto',
  keyboardLayout: 'auto',
  keyboardNumpad: false,
  keyboardFunctionRow: false,
  keyboardGuidance: true,
  recoverPauseTime: false,
};

function isFontSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 14 && value <= 48;
}

function restoreSettings(value: unknown): PracticeSettings {
  const settings = { ...DEFAULT_SETTINGS };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return settings;
  const saved = value as Record<string, unknown>;
  if (isPracticeFont(saved['fontFamily'])) settings.fontFamily = saved['fontFamily'];
  if (isFontSize(saved['fontSize'])) settings.fontSize = saved['fontSize'];
  for (const key of [
    'pageTransitions',
    'showTime',
    'showSpeed',
    'showErrors',
    'showProgress',
    'stopOnError',
    'mergeErrors',
    'showKeyboard',
    'keyboardNumpad',
    'keyboardFunctionRow',
    'keyboardGuidance',
    'recoverPauseTime',
  ] as const) {
    if (typeof saved[key] === 'boolean') settings[key] = saved[key];
  }
  if (saved['speedUnit'] === 'cpm' || saved['speedUnit'] === 'wpm') {
    settings.speedUnit = saved['speedUnit'];
  }
  if (saved['progressUnit'] === 'characters' || saved['progressUnit'] === 'words') {
    settings.progressUnit = saved['progressUnit'];
  }
  if (
    saved['caretStyle'] === 'line' ||
    saved['caretStyle'] === 'underline' ||
    saved['caretStyle'] === 'block'
  ) {
    settings.caretStyle = saved['caretStyle'];
  }
  if (saved['errorDisplay'] === 'count' || saved['errorDisplay'] === 'percentage') {
    settings.errorDisplay = saved['errorDisplay'];
  }
  if (isKeyboardPlatformPreference(saved['keyboardPlatform'])) {
    settings.keyboardPlatform = saved['keyboardPlatform'];
  }
  if (saved['keyboardLanguage'] === 'auto' || isLanguage(saved['keyboardLanguage'])) {
    settings.keyboardLanguage = saved['keyboardLanguage'];
  }
  if (isKeyboardLayoutPreference(saved['keyboardLayout'])) {
    settings.keyboardLayout = saved['keyboardLayout'];
  }
  if (saved['keyboardColorMode'] === 'plain' || saved['keyboardColorMode'] === 'fingers') {
    settings.keyboardColorMode = saved['keyboardColorMode'];
  }
  return settings;
}

// Only preferences shared across screens belong here; never the active exercise.
export const AppSettingsStore = signalStore(
  { providedIn: 'root' },
  withState({
    language: 'en' as Language,
    textLanguage: 'en' as Language,
    theme: 'light' as Theme,
    ...DEFAULT_SETTINGS,
  }),
  withMethods((store) => {
    const translate = inject(TranslateService);
    const document = inject(DOCUMENT);
    const title = inject(Title);
    const meta = inject(Meta);

    function saveSettings(change: Partial<PracticeSettings>): void {
      patchState(store, change);
      const settings: PracticeSettings = {
        pageTransitions: store.pageTransitions(),
        fontFamily: store.fontFamily(),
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
        showKeyboard: store.showKeyboard(),
        keyboardColorMode: store.keyboardColorMode(),
        keyboardPlatform: store.keyboardPlatform(),
        keyboardLanguage: store.keyboardLanguage(),
        keyboardLayout: store.keyboardLayout(),
        keyboardNumpad: store.keyboardNumpad(),
        keyboardFunctionRow: store.keyboardFunctionRow(),
        keyboardGuidance: store.keyboardGuidance(),
        recoverPauseTime: store.recoverPauseTime(),
      };
      try {
        document.defaultView?.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // Persistence is optional; never interrupt an active practice session.
      }
    }

    function setLanguage(language: string): void {
      if (!isLanguage(language)) return;
      translate.use(language);
      patchState(store, { language });
      document.documentElement.lang = languageMetadata(language).locale;
      title.setTitle(translate.instant('app.title'));
      meta.updateTag({ name: 'description', content: translate.instant('app.description') });
      try {
        document.defaultView?.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      } catch {
        // Persistence is optional; never interrupt an active practice session.
      }
    }

    function setTextLanguage(textLanguage: string): void {
      if (!isLanguage(textLanguage)) return;
      patchState(store, { textLanguage });
      try {
        document.defaultView?.localStorage.setItem(TEXT_LANGUAGE_STORAGE_KEY, textLanguage);
      } catch {
        // Persistence is optional; switching still works for this visit.
      }
    }

    function setTheme(theme: string): void {
      if (theme !== 'light' && theme !== 'dark') return;
      patchState(store, { theme });
      document.documentElement.dataset['theme'] = theme;
      try {
        document.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // Persistence is optional; switching still works for this visit.
      }
    }

    return {
      initialize(): void {
        // Bundled dictionaries make the first render independent of network requests.
        const dictionaries = { en, ru, es, pt, 'pt-PT': ptPT, it, de, fr };
        for (const { code } of LANGUAGES) translate.setTranslation(code, dictionaries[code]);
        translate.addLangs(LANGUAGES.map(({ code }) => code));
        translate.setFallbackLang('en');
        let language: Language = 'en';
        try {
          const savedLanguage = document.defaultView?.localStorage.getItem(LANGUAGE_STORAGE_KEY);
          if (isLanguage(savedLanguage)) language = savedLanguage;
        } catch {
          // Storage may be disabled; switching still works for this visit.
        }
        const legacyTextLanguage = language;
        // An explicit URL always wins over a previously saved interface language.
        const route = parseRoute(document.location?.pathname ?? '/');
        if (route.page !== 'not-found') language = route.language;
        let theme: Theme = 'light';
        try {
          const savedTheme = document.defaultView?.localStorage.getItem(THEME_STORAGE_KEY);
          if (savedTheme === 'light' || savedTheme === 'dark') theme = savedTheme;
        } catch {
          // Storage may be disabled; switching still works for this visit.
        }
        let textLanguage: Language = legacyTextLanguage;
        let settings = { ...DEFAULT_SETTINGS };
        try {
          const saved = document.defaultView?.localStorage.getItem(SETTINGS_STORAGE_KEY);
          if (saved) {
            const preferences: unknown = JSON.parse(saved);
            settings = restoreSettings(preferences);
            // Preserve the separate text preference from older versions when available.
            if (preferences && typeof preferences === 'object' && !Array.isArray(preferences)) {
              const legacyLanguage = (preferences as Record<string, unknown>)['textLanguage'];
              if (isLanguage(legacyLanguage)) textLanguage = legacyLanguage;
            }
          }
        } catch {
          // Ignore malformed or inaccessible preferences and use the defaults.
        }
        try {
          const savedTextLanguage =
            document.defaultView?.localStorage.getItem(TEXT_LANGUAGE_STORAGE_KEY);
          if (isLanguage(savedTextLanguage)) textLanguage = savedTextLanguage;
        } catch {
          // Keep the migrated preference when storage is unavailable.
        }
        // Persist the validated preferences and migrate the text language to its own key.
        saveSettings(settings);
        setLanguage(language);
        setTextLanguage(textLanguage);
        setTheme(theme);
      },
      setLanguage,
      setTextLanguage,
      setTheme,
      toggleTheme(): void {
        setTheme(store.theme() === 'light' ? 'dark' : 'light');
      },
      resetToDefaults(): void {
        saveSettings(DEFAULT_SETTINGS);
      },
      setPageTransitions(pageTransitions: boolean): void {
        if (typeof pageTransitions === 'boolean') saveSettings({ pageTransitions });
      },
      setFontSize(fontSize: number): void {
        if (isFontSize(fontSize)) saveSettings({ fontSize });
      },
      setFontFamily(fontFamily: string): void {
        if (isPracticeFont(fontFamily)) saveSettings({ fontFamily });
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
        if (caretStyle === 'line' || caretStyle === 'underline' || caretStyle === 'block') {
          saveSettings({ caretStyle });
        }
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
      setShowKeyboard(showKeyboard: boolean): void {
        if (typeof showKeyboard === 'boolean') saveSettings({ showKeyboard });
      },
      setKeyboardColorMode(keyboardColorMode: string): void {
        if (keyboardColorMode === 'plain' || keyboardColorMode === 'fingers') {
          saveSettings({ keyboardColorMode });
        }
      },
      setKeyboardPlatform(keyboardPlatform: string): void {
        if (isKeyboardPlatformPreference(keyboardPlatform)) saveSettings({ keyboardPlatform });
      },
      setKeyboardLanguage(keyboardLanguage: string): void {
        if (keyboardLanguage === 'auto' || isLanguage(keyboardLanguage)) {
          saveSettings({ keyboardLanguage });
        }
      },
      setKeyboardLayout(keyboardLayout: string): void {
        if (isKeyboardLayoutPreference(keyboardLayout)) saveSettings({ keyboardLayout });
      },
      setKeyboardNumpad(keyboardNumpad: boolean): void {
        if (typeof keyboardNumpad === 'boolean') saveSettings({ keyboardNumpad });
      },
      setKeyboardFunctionRow(keyboardFunctionRow: boolean): void {
        if (typeof keyboardFunctionRow === 'boolean') saveSettings({ keyboardFunctionRow });
      },
      setKeyboardGuidance(keyboardGuidance: boolean): void {
        if (typeof keyboardGuidance === 'boolean') saveSettings({ keyboardGuidance });
      },
      setRecoverPauseTime(recoverPauseTime: boolean): void {
        if (typeof recoverPauseTime === 'boolean') saveSettings({ recoverPauseTime });
      },
    };
  }),
);

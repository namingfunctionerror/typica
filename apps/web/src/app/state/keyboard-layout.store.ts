import { computed, DOCUMENT, inject, Injectable } from '@angular/core';
import { detectKeyboardPlatform } from './keyboard-platform';
import { AppSettingsStore } from './app-settings.store';
import {
  KEYBOARD_LAYOUT_NAMES,
  keyboardLayoutsForLanguage,
  resolveKeyboardLayout,
} from '@typica/typing-core';

// Display preferences are independent from the text and the OS input source.
@Injectable({ providedIn: 'root' })
export class KeyboardLayoutStore {
  private readonly settings = inject(AppSettingsStore);
  readonly detectedPlatform = detectKeyboardPlatform(inject(DOCUMENT).defaultView?.navigator);
  readonly platform = computed(() => {
    const preference = this.settings.keyboardPlatform();
    return preference === 'auto' ? this.detectedPlatform : preference;
  });
  readonly language = computed(() => {
    const preference = this.settings.keyboardLanguage();
    return preference === 'auto' ? this.settings.textLanguage() : preference;
  });
  readonly availableLayouts = computed(() => keyboardLayoutsForLanguage(this.language()));
  readonly layout = computed(() =>
    resolveKeyboardLayout(this.language(), this.settings.keyboardLayout()),
  );
  // An incompatible saved variant falls back without forgetting the user's choice
  // when automatic language follows a different exercise.
  readonly layoutPreference = computed(() => {
    const preference = this.settings.keyboardLayout();
    return preference === 'auto' || this.availableLayouts().includes(preference)
      ? preference
      : 'auto';
  });
  readonly layoutName = computed(() => KEYBOARD_LAYOUT_NAMES[this.layout()]);
  readonly summary = computed(
    () =>
      `${this.language().toUpperCase()} · ${this.layoutName()} · ${this.platform() === 'mac' ? 'macOS' : 'Windows'}`,
  );
}

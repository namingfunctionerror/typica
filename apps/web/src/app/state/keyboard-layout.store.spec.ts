import { DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeyboardLayoutPreference } from '@typica/typing-core';
import {
  AppSettingsStore,
  type KeyboardLanguagePreference,
  type Language,
} from './app-settings.store';
import type { KeyboardPlatformPreference, BrowserPlatformHints } from './keyboard-platform';
import { KeyboardLayoutStore } from './keyboard-layout.store';

function setup(hints: BrowserPlatformHints = {}) {
  const settings = {
    language: signal<Language>('en'),
    textLanguage: signal<Language>('ru'),
    keyboardPlatform: signal<KeyboardPlatformPreference>('auto'),
    keyboardLanguage: signal<KeyboardLanguagePreference>('auto'),
    keyboardLayout: signal<KeyboardLayoutPreference>('auto'),
  };
  const getLayoutMap = vi.fn().mockResolvedValue(new Map([['KeyA', 'a']]));
  const keyboard = Object.assign(new EventTarget(), { getLayoutMap });
  const view = Object.assign(new EventTarget(), { navigator: { keyboard, ...hints } });
  const document = Object.assign(new EventTarget(), { defaultView: view });
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: document },
      { provide: AppSettingsStore, useValue: settings },
    ],
  });
  return { store: TestBed.inject(KeyboardLayoutStore), settings, document, view, keyboard };
}

describe('KeyboardLayoutStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('follows the text language independently of the interface language', () => {
    const { store, settings } = setup();
    expect(store.language()).toBe('ru');
    settings.textLanguage.set('en');
    expect(store.language()).toBe('en');
    settings.language.set('ru');
    expect(store.language()).toBe('en');
    settings.textLanguage.set('ru');
    expect(store.language()).toBe('ru');
  });

  it('keeps a manual language independent and resolves supported layouts', () => {
    const { store, settings } = setup();
    settings.keyboardLanguage.set('en');
    settings.keyboardLayout.set('dvorak');
    expect(store.language()).toBe('en');
    expect(store.layout()).toBe('dvorak');
    settings.textLanguage.set('fr');
    expect(store.language()).toBe('en');
    expect(store.layout()).toBe('dvorak');
    settings.keyboardLanguage.set('auto');
    expect(store.language()).toBe('fr');
    expect(store.layout()).toBe('azerty');
    expect(store.layoutPreference()).toBe('auto');
    settings.textLanguage.set('en');
    expect(store.layout()).toBe('dvorak');
    expect(store.layoutPreference()).toBe('dvorak');
    settings.keyboardLanguage.set('de');
    expect(store.layout()).toBe('qwertz');
    expect(store.summary()).toContain('DE · QWERTZ');
  });

  it('uses browser platform hints until a saved preference overrides them', () => {
    const { store, settings } = setup({ platform: 'MacIntel' });
    expect(store.detectedPlatform).toBe('mac');
    expect(store.platform()).toBe('mac');
    settings.keyboardPlatform.set('windows');
    expect(store.platform()).toBe('windows');
    settings.textLanguage.set('en');
    expect(store.platform()).toBe('windows');
    settings.keyboardPlatform.set('auto');
    expect(store.platform()).toBe('mac');
  });

  it('keeps the required layout when the OS layout, typed keys or window focus change', async () => {
    const { store, settings, document, view, keyboard } = setup();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }));
    keyboard.dispatchEvent(new Event('layoutchange'));
    view.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    expect(store.language()).toBe('ru');
    expect(settings.textLanguage()).toBe('ru');
    expect(keyboard.getLayoutMap).not.toHaveBeenCalled();
    settings.textLanguage.set('en');
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'й' }));
    expect(store.language()).toBe('en');
  });
});

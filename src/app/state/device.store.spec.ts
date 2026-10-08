import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { DeviceStore } from './device.store';

describe('DeviceStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it.each([
    {
      name: 'macOS from Client Hints',
      navigator: { userAgentData: { platform: 'macOS' }, platform: 'MacIntel' },
      platform: 'macos',
      isApple: true,
    },
    {
      name: 'macOS from the legacy platform',
      navigator: { platform: 'MacIntel' },
      platform: 'macos',
      isApple: true,
    },
    {
      name: 'iPadOS with a desktop user agent',
      navigator: {
        platform: 'MacIntel',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
      },
      platform: 'ios',
      isApple: true,
    },
    {
      name: 'iOS from the user agent',
      navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' },
      platform: 'ios',
      isApple: true,
    },
    {
      name: 'Windows from Client Hints',
      navigator: { userAgentData: { platform: 'Windows' }, platform: 'Win32' },
      platform: 'windows',
      isApple: false,
    },
    {
      name: 'Windows from the user agent',
      navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      platform: 'windows',
      isApple: false,
    },
    {
      name: 'Linux after empty Client Hints',
      navigator: { userAgentData: { platform: '' }, platform: 'Linux x86_64' },
      platform: 'linux',
      isApple: false,
    },
    {
      name: 'Android with a Linux platform',
      navigator: { platform: 'Linux armv8l', userAgent: 'Mozilla/5.0 (Linux; Android 16)' },
      platform: 'android',
      isApple: false,
    },
    {
      name: 'an unrecognized device',
      navigator: {},
      platform: 'unknown',
      isApple: false,
    },
  ])('uses the appropriate shortcut for $name', ({ navigator, platform, isApple }) => {
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: { navigator } } }],
    });
    const store = TestBed.inject(DeviceStore);
    expect(store.platform()).toBe(platform);
    expect(store.isApple()).toBe(isApple);
    expect(store.pasteShortcut()).toBe(isApple ? '⌘V' : 'Ctrl+V');
  });

  it('uses a safe fallback without a browser window', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: null } }],
    });
    const store = TestBed.inject(DeviceStore);
    expect(store.platform()).toBe('unknown');
    expect(store.isApple()).toBe(false);
    expect(store.pasteShortcut()).toBe('Ctrl+V');
  });
});

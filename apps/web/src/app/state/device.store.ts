import { computed, DOCUMENT, inject } from '@angular/core';
import { signalStore, withComputed, withState } from '@ngrx/signals';

export type DevicePlatform = 'macos' | 'ios' | 'windows' | 'android' | 'linux' | 'unknown';

interface DeviceNavigator {
  platform?: string;
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: { platform?: string };
}

function detectPlatform(navigator: DeviceNavigator | undefined): DevicePlatform {
  if (!navigator) return 'unknown';
  const platforms = [navigator.userAgentData?.platform, navigator.platform];
  const userAgent = navigator.userAgent ?? '';
  if (
    /iPad|iPhone|iPod/i.test([...platforms, userAgent].join(' ')) ||
    (platforms.some((platform) => /Mac/i.test(platform ?? '')) &&
      (navigator.maxTouchPoints ?? 0) > 1)
  ) {
    return 'ios';
  }
  // Android may report Linux as its legacy platform.
  if (/Android/i.test([...platforms, userAgent].join(' '))) return 'android';
  for (const platform of [...platforms, userAgent]) {
    if (!platform) continue;
    if (/Mac/i.test(platform)) return 'macos';
    if (/Win/i.test(platform)) return 'windows';
    if (/Linux/i.test(platform)) return 'linux';
  }
  return 'unknown';
}

// Device facts are read from the current browser, never restored from saved preferences.
export const DeviceStore = signalStore(
  { providedIn: 'root' },
  withState(() => ({
    platform: detectPlatform(inject(DOCUMENT).defaultView?.navigator),
  })),
  withComputed((store) => ({
    isApple: computed(() => store.platform() === 'macos' || store.platform() === 'ios'),
  })),
  withComputed((store) => ({
    pasteShortcut: computed(() => (store.isApple() ? '⌘V' : 'Ctrl+V')),
  })),
);

export type KeyboardPlatform = 'mac' | 'windows';
export type KeyboardPlatformPreference = 'auto' | KeyboardPlatform;

export interface BrowserPlatformHints {
  readonly userAgentData?: { readonly platform?: string };
  readonly platform?: string;
  readonly userAgent?: string;
}

export function isKeyboardPlatformPreference(value: unknown): value is KeyboardPlatformPreference {
  return value === 'auto' || value === 'mac' || value === 'windows';
}

// Browser hints describe the device family, not the selected OS input language.
// Prefer Client Hints when available; Safari and Firefox need the older fallback.
export function detectKeyboardPlatform(navigator?: BrowserPlatformHints | null): KeyboardPlatform {
  const platform = navigator?.userAgentData?.platform || navigator?.platform;
  const hint = platform || navigator?.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(hint) ? 'mac' : 'windows';
}

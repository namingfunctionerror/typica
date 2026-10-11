import { describe, expect, it } from 'vitest';
import { detectKeyboardPlatform, type BrowserPlatformHints } from './keyboard-platform';

describe('detectKeyboardPlatform', () => {
  it.each<[BrowserPlatformHints | null | undefined, 'mac' | 'windows']>([
    [{ userAgentData: { platform: 'macOS' }, platform: 'Linux x86_64' }, 'mac'],
    [{ userAgentData: { platform: 'Windows' }, platform: 'MacIntel' }, 'windows'],
    [{ platform: 'MacIntel' }, 'mac'],
    [{ platform: 'iPad' }, 'mac'],
    [{ platform: 'iPhone' }, 'mac'],
    [{ platform: 'Win32' }, 'windows'],
    [{ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }, 'mac'],
    [{ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, 'windows'],
    [{ userAgentData: { platform: '' }, platform: 'MacIntel' }, 'mac'],
    [{ platform: 'Linux x86_64' }, 'windows'],
    [{}, 'windows'],
    [null, 'windows'],
    [undefined, 'windows'],
  ])('resolves %j as %s', (hints, expected) => {
    expect(detectKeyboardPlatform(hints)).toBe(expected);
  });
});

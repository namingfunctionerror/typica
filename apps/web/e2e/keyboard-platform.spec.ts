import { expect, test } from '@playwright/test';

for (const platform of ['mac', 'windows'] as const) {
  test(`detects ${platform}, previews and persists an override with matching punctuation guidance`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, 'userAgentData', {
        configurable: true,
        value: { platform: platform === 'mac' ? 'macOS' : 'Windows' },
      });
      localStorage.setItem('typica.textLanguage', 'ru');
    }, platform);
    await page.goto('/en/practice/');
    await page.locator('.text-settings-button').click();
    await page.locator('app-custom-text-dialog textarea').fill(',а');
    await page.locator('app-custom-text-dialog .apply').click();
    await page.locator('app-keyboard-drawer .keyboard-handle button').click();
    const keyboard = page.locator('app-keyboard-drawer .main-keyboard');
    await expect(
      keyboard.locator(`[data-code="${platform === 'mac' ? 'Digit6' : 'Slash'}"]`),
    ).toHaveClass(/guided/);
    await expect(keyboard.locator('[data-code="MetaLeft"]')).toContainText(
      platform === 'mac' ? 'command' : 'Win',
    );

    await page.locator('.settings-button').click();
    const settings = page.locator('app-settings-panel dialog');
    await expect(settings.locator('.settings-group')).toHaveCount(4);
    await expect(settings.locator('.platform-preview app-keyboard')).toHaveCount(3);
    await expect(settings.locator('[name="keyboard-platform"][value="auto"]')).toBeChecked();
    const override = platform === 'mac' ? 'windows' : 'mac';
    await settings.locator(`[name="keyboard-platform"][value="${override}"]`).check();
    await settings.locator('.done').click();
    await expect(
      keyboard.locator(`[data-code="${override === 'mac' ? 'Digit6' : 'Slash'}"]`),
    ).toHaveClass(/guided/);
    await expect(keyboard.locator('[data-code="MetaLeft"]')).toContainText(
      override === 'mac' ? 'command' : 'Win',
    );
    await page.reload();
    await page.locator('.settings-button').click();
    await expect(settings.locator(`[name="keyboard-platform"][value="${override}"]`)).toBeChecked();
    await settings.locator('[name="keyboard-platform"][value="auto"]').check();
    await settings.locator('.done').click();
    await expect(keyboard.locator('[data-code="MetaLeft"]')).toContainText(
      platform === 'mac' ? 'command' : 'Win',
    );
  });
}

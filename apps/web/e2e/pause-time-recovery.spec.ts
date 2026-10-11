import { expect, test } from '@playwright/test';

for (const scenario of [
  { pause: 'idle', enabled: true, pausedTime: '00:06' },
  { pause: 'manual', enabled: true, pausedTime: '00:04' },
  { pause: 'idle', enabled: false, pausedTime: '00:06' },
] as const) {
  test(`${scenario.pause} pause ${scenario.enabled ? 'recovers the typing rhythm' : 'keeps normal timing by default'}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en/practice/');
    await page.locator('.settings-button').click();
    const settings = page.locator('app-settings-panel dialog');
    const recovery = settings.locator('#recover-pause-time');
    await expect(recovery).not.toBeChecked();
    await expect(settings.getByRole('img', { name: 'Experimental setting' })).toBeVisible();
    if (scenario.enabled) await recovery.check();
    await settings.locator('.done').click();
    await page.locator('.text-settings-button').click();
    const editor = page.locator('app-custom-text-dialog dialog');
    await editor.locator('textarea').fill('abcdefghijk');
    await editor.locator('.apply').click();
    const field = page.locator('.capture');
    await expect(field).toBeFocused();
    await page.clock.install();
    await page.keyboard.insertText('a');
    await page.clock.runFor(1000);
    await page.keyboard.insertText('b');
    await page.clock.runFor(scenario.pause === 'idle' ? 5000 : 3000);
    if (scenario.pause === 'manual') await page.locator('.pause').click();
    await expect(page.locator('.card')).toHaveClass(/paused/);
    await expect(page.getByTestId('time')).toHaveText(scenario.pausedTime);
    await page.clock.runFor(10_000);
    await page.keyboard.insertText('x');
    await expect(field).toHaveValue('ab');
    await expect(page.locator('.card')).toHaveClass(/paused/);
    await page.keyboard.insertText('c');
    await expect(field).toHaveValue('abc');
    await expect(page.locator('.card')).not.toHaveClass(/paused/);
    await expect(page.getByTestId('time')).toHaveText(
      scenario.enabled ? '00:02' : scenario.pausedTime,
    );
    const timer = page.getByTestId('time').locator('app-animated-time');
    if (scenario.enabled) {
      await expect(timer).toHaveClass(/recovering/);
      await expect(timer).toHaveCSS('color', 'rgb(83, 170, 128)');
      expect(await timer.evaluate((element) => element.getAnimations({ subtree: true }))).toEqual(
        [],
      );
      await page.clock.runFor(420);
    }
    await expect(timer).not.toHaveClass(/recovering/);
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('typica.settings')!).recoverPauseTime,
      ),
    ).toBe(scenario.enabled);
  });
}

import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    languageMotion: {
      freeze: boolean;
      records: Array<{ phase: string; animation: Animation }>;
    };
  }
}

async function observeWipe(page: Page, freeze = false) {
  await page.addInitScript((freeze) => {
    window.languageMotion = { freeze, records: [] };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (this.parentElement?.matches('div[data-language-wipe]')) {
        const phase = document.documentElement.dataset['languageWipe'] ?? '';
        window.languageMotion.records.push({ phase, animation });
        if (window.languageMotion.freeze)
          queueMicrotask(() => {
            animation.pause();
            animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.4;
          });
      }
      return animation;
    };
  }, freeze);
}

async function chooseLocale(page: Page, name: string) {
  await page.locator('.interface-languages summary').click();
  await page.locator('.interface-languages').getByRole('link', { name, exact: true }).click();
}

async function finishPhase(page: Page, phase: string) {
  await page.evaluate((phase) => {
    for (const record of window.languageMotion.records)
      if (record.phase === phase && record.animation.playState !== 'idle')
        record.animation.finish();
  }, phase);
}

async function clean(page: Page) {
  await expect(page.locator('html')).not.toHaveAttribute('data-language-wipe');
  await expect(page.locator('div[data-language-wipe]')).toHaveCount(0);
  expect(await page.evaluate(() => CSS.highlights.has('typica-language-wipe'))).toBe(false);
}

test('locale wipe erases and reveals text while preserving form values and controls', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 645, height: 680 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeWipe(page, true);
  await page.goto('/en/account/');
  await page.locator('#login-identifier').fill('remember-this-username');
  await page.locator('#login-password').fill('unchanged-test-value1!');
  const button = page.locator('#login-form button');
  const bounds = await button.boundingBox();
  await chooseLocale(page, 'Français');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'out');
  await expect(page.locator('div[data-language-wipe]')).toContainText('Welcome back');
  await expect(page.locator('div[data-language-wipe]')).not.toContainText('remember-this-username');
  await expect(page.locator('div[data-language-wipe]')).not.toContainText('unchanged-test-value1!');
  expect(await button.boundingBox()).toEqual(bounds);
  await page.screenshot({ path: testInfo.outputPath('locale-erase.png') });
  await finishPhase(page, 'out');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'loading');
  const loadingStarted = Date.now();
  await page.screenshot({ path: testInfo.outputPath('locale-loading.png') });
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'in');
  expect(Date.now() - loadingStarted).toBeGreaterThanOrEqual(550);
  await expect(page.locator('div[data-language-wipe]')).toContainText('Ravi de vous revoir');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('#login-identifier')).toHaveValue('remember-this-username');
  await expect(page.locator('#login-password')).toHaveValue('unchanged-test-value1!');
  const frames = await page.evaluate(() =>
    window.languageMotion.records.map(({ phase, animation }) => ({
      phase,
      duration: animation.effect!.getTiming().duration,
      clips: (animation.effect as KeyframeEffect).getKeyframes().map((frame) => frame['clipPath']),
    })),
  );
  expect(frames.find((frame) => frame.phase === 'out')?.clips).toEqual([
    'inset(0px 0% 0px 0px)',
    'inset(0px 100% 0px 0px)',
  ]);
  expect(frames.find((frame) => frame.phase === 'in')?.clips).toEqual([
    'inset(0px 100% 0px 0px)',
    'inset(0px 0% 0px 0px)',
  ]);
  expect(frames.find((frame) => frame.phase === 'out')?.duration).toBe(185);
  expect(frames.find((frame) => frame.phase === 'in')?.duration).toBe(850);
  await page.screenshot({ path: testInfo.outputPath('locale-reveal.png') });
  await finishPhase(page, 'in');
  await clean(page);
  await expect(page.locator('#account-title')).toHaveText('Ravi de vous revoir');
});

test('locale wipe works inside the open settings dialog and leaves it usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeWipe(page, true);
  await page.goto('/en/');
  await page.locator('.settings-button').click();
  const dialog = page.locator('app-settings-panel dialog[open]');
  await dialog.locator('#settings-tab-appearance').click();
  await dialog.locator('#interface-language').click();
  await page.getByRole('option', { name: 'Deutsch', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'out');
  await expect(dialog.locator('div[data-language-wipe]')).toHaveCount(1);
  await finishPhase(page, 'out');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'loading');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'in');
  await expect(dialog.locator('div[data-language-wipe]')).toContainText('Sprache');
  await finishPhase(page, 'in');
  await clean(page);
  await expect(page).toHaveURL(/\/de\/$/);
  await dialog.locator('.done').click();
  await expect(dialog).toHaveCount(0);
});

test('interrupted locale changes clean up overlays and keep the latest navigation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeWipe(page, true);
  await page.goto('/en/account/');
  await chooseLocale(page, 'Français');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'out');
  await chooseLocale(page, 'Deutsch');
  await expect(page).toHaveURL(/\/de\/account\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'out');
  await page.setViewportSize({ width: 640, height: 800 });
  await clean(page);
  await expect(page.locator('#account-title')).toHaveText('Willkommen zurück');
  await chooseLocale(page, 'Français');
  await expect(page.locator('html')).toHaveAttribute('data-language-wipe', 'out');
  await page.locator('.timed-test-button:visible').click();
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  await clean(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
});

for (const condition of ['setting', 'reduced-motion', 'unsupported'] as const) {
  test(`locale switches immediately for ${condition}`, async ({ page }) => {
    await page.emulateMedia({
      reducedMotion: condition === 'reduced-motion' ? 'reduce' : 'no-preference',
    });
    await page.addInitScript((condition) => {
      if (condition === 'setting')
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false }));
      if (condition === 'unsupported')
        Object.defineProperty(window, 'Highlight', { value: undefined, configurable: true });
    }, condition);
    await observeWipe(page);
    await page.goto('/en/account/');
    await chooseLocale(page, 'Français');
    await expect(page.locator('#account-title')).toHaveText('Ravi de vous revoir');
    await clean(page);
    expect(await page.evaluate(() => window.languageMotion.records.length)).toBe(0);
  });
}

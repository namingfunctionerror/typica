import { expect, test, type Page } from '@playwright/test';

interface MotionRecord {
  part: string;
  target: Element;
  animation: Animation;
}
declare global {
  interface Window {
    iconMotion: MotionRecord[];
  }
}

async function observeMotion(page: Page) {
  await page.addInitScript(() => {
    window.iconMotion = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      const part = this.getAttribute('data-nav-motion');
      if (part || this.closest('app-brand')) {
        window.iconMotion.push({ part: part ?? 'brand', target: this, animation });
      }
      return animation;
    };
  });
}

async function motion(page: Page, part: string) {
  await expect
    .poll(() =>
      page.evaluate(
        (part) =>
          window.iconMotion.filter((record) => record.part === part && record.target.isConnected)
            .length,
        part,
      ),
    )
    .toBeGreaterThan(0);
  return page.evaluate((part) => {
    const record = window.iconMotion.findLast(
      (record) => record.part === part && record.target.isConnected,
    )!;
    const effect = record.animation.effect as KeyframeEffect;
    return {
      duration: effect.getTiming().duration,
      delay: effect.getTiming().delay,
      frames: effect.getKeyframes().map((frame) => ({
        transform: frame['transform'],
        opacity: frame['opacity'],
      })),
    };
  }, part);
}

test('navigation keeps the requested icon parts moving across page replacement', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeMotion(page);
  await page.goto('/en/account/');
  await page.locator('.timed-test-button:visible').click();
  await expect(page).toHaveURL(/\/en\/test\/$/);
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  const hand = await motion(page, 'stopwatch-hand');
  expect(hand.duration).toBe(575);
  expect(hand.frames.map((frame) => frame.transform)).toEqual(['rotate(0deg)', 'rotate(360deg)']);
  expect(
    await page
      .locator('.stopwatch-fixed-hand:visible')
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
  await page.locator('.history-button:visible').click();
  await expect(page.locator('app-history-page')).toBeVisible();
  const ring = await motion(page, 'history-ring');
  expect(ring.frames.map((frame) => frame.transform)).toEqual(['rotate(0deg)', 'rotate(360deg)']);
  await expect(page.locator('.history-ring:visible path[transform]')).toHaveAttribute(
    'transform',
    'rotate(20 3 11)',
  );
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
  await page.locator('.practice-button:visible').click();
  await expect(page.locator('app-typing-page')).toBeVisible();
  expect((await motion(page, 'practice')).frames.map((frame) => frame.opacity)).toEqual([
    '0',
    '1',
    '0',
  ]);
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
  await page.locator('.settings-button:visible').click();
  expect((await motion(page, 'gear')).frames.at(-1)?.transform).toBe('rotate(45deg)');
  await page.locator('app-settings-panel dialog[open] .done').click();
  await expect
    .poll(async () => (await motion(page, 'gear')).frames.at(-1)?.transform)
    .toBe('rotate(-45deg)');
  await page.locator('.appearance-button:visible').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect((await motion(page, 'theme-sun')).frames.at(-1)?.opacity).toBe('1');
  await expect(page.locator('.theme-sun:visible')).toHaveCSS('opacity', '1');
  await page.locator('.appearance-button:visible').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.theme-moon:visible')).toHaveCSS('opacity', '1');
  await expect(page.locator('.theme-sun:visible')).toHaveCSS('opacity', '0');
});

test('stopwatch cap stays pressed until mouse release and cancellation does not navigate', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeMotion(page);
  await page.goto('/en/account/');
  const button = page.locator('.timed-test-button:visible');
  const cap = page.locator('[data-nav-motion="stopwatch-cap"]:visible');
  const bounds = (await button.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await expect(cap).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 2.2)');
  // Keep holding beyond an entire hand revolution: no automatic release or navigation.
  await page.waitForTimeout(650);
  await expect(cap).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 2.2)');
  const capMotion = await motion(page, 'stopwatch-cap');
  expect(capMotion.duration).toBe(170);
  expect(capMotion.frames.map(({ transform }) => transform)).toEqual([
    'translateY(0px)',
    'translateY(2.2px)',
  ]);
  expect(
    await cap.evaluate((element) => {
      const maskGroup = element.parentElement!;
      const face = element.closest('svg')!.querySelector('.stopwatch-face')!;
      return (
        maskGroup.hasAttribute('mask') &&
        Boolean(maskGroup.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
  ).toBe(true);
  await expect(page).toHaveURL(/\/en\/account\/$/);
  expect(
    await page.evaluate(() => window.iconMotion.some(({ part }) => part === 'stopwatch-hand')),
  ).toBe(false);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/en\/test\/$/);
  expect((await motion(page, 'stopwatch-hand')).duration).toBe(575);
  await expect(cap).toHaveCSS('transform', 'none');
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
  await expect
    .poll(() =>
      page.evaluate(
        () => document.getAnimations().filter(({ id }) => id === 'nav-stopwatch-hand').length,
      ),
    )
    .toBe(0);

  const handRuns = await page.evaluate(
    () => window.iconMotion.filter(({ part }) => part === 'stopwatch-hand').length,
  );
  await button.hover();
  await page.mouse.down();
  await expect(cap).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 2.2)');
  await page.mouse.move(300, 20);
  await page.mouse.up();
  await expect(cap).toHaveCSS('transform', 'none');
  expect(
    await page.evaluate(
      () => window.iconMotion.filter(({ part }) => part === 'stopwatch-hand').length,
    ),
  ).toBe(handRuns);
});

for (const dismissal of ['close', 'escape', 'backdrop'] as const) {
  test(`settings gear reverses when dismissed via ${dismissal}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await observeMotion(page);
    await page.goto('/en/');
    await page.locator('.settings-button:visible').click();
    const dialog = page.locator('app-settings-panel dialog[open]');
    await expect(dialog).toBeVisible();
    expect((await motion(page, 'gear')).frames.at(-1)?.transform).toBe('rotate(45deg)');
    if (dismissal === 'close') await dialog.locator('.close').click();
    else if (dismissal === 'escape') await page.keyboard.press('Escape');
    else await page.mouse.click(100, 100);
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await motion(page, 'gear')).frames.at(-1)?.transform)
      .toBe('rotate(-45deg)');
    expect((await motion(page, 'gear')).duration).toBe(370);
  });
}

test('logo clicks replay the six-letter wave on arrival home and on repeated clicks', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeMotion(page);
  await page.goto('/en/test/');
  await page.locator('app-brand:visible a').click();
  await expect(page.locator('.home-page')).toBeVisible();
  await motion(page, 'brand');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.iconMotion.filter(({ part, target }) => part === 'brand' && target.isConnected)
            .length,
      ),
    )
    .toBe(6);
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition');
  const before = await page.evaluate(() => window.iconMotion.length);
  await page.locator('app-brand:visible a').click();
  await page.locator('app-brand:visible a').click();
  expect(await page.evaluate(() => window.iconMotion.length)).toBe(before + 12);
  await expect(page).toHaveURL(/\/en\/$/);
});

for (const condition of ['setting', 'reduced-motion'] as const) {
  test(`navigation remains usable without decorative motion for ${condition}`, async ({ page }) => {
    await page.emulateMedia({
      reducedMotion: condition === 'reduced-motion' ? 'reduce' : 'no-preference',
    });
    await page.addInitScript((condition) => {
      if (condition === 'setting')
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false }));
    }, condition);
    await observeMotion(page);
    await page.goto('/en/account/');
    await page.locator('.timed-test-button:visible').click();
    await expect(page.locator('app-timed-test-page')).toBeVisible();
    await page.locator('.appearance-button:visible').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('app-brand:visible a').click();
    await expect(page.locator('.home-page')).toBeVisible();
    await page.locator('.settings-button:visible').click();
    await expect(page.locator('app-settings-panel dialog[open]')).toBeVisible();
    await page.locator('app-settings-panel dialog[open] .done').click();
    expect(await page.evaluate(() => window.iconMotion)).toEqual([]);
  });
}

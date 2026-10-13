import { expect, test, type Page } from '@playwright/test';
import type { AuthUser } from '@typica/contracts';
import { SITE_LOCALES } from '../src/app/routing/site-routes';

const user: AuthUser = {
  id: '30000000-0000-4000-8000-000000000001',
  email: 'maya@example.test',
  displayName: 'Maya',
  emailVerified: true,
  hasPassword: true,
};

async function mockIdentity(page: Page, identity: AuthUser | null): Promise<void> {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/session')
      return route.fulfill({
        json: {
          accountsEnabled: true,
          user: identity,
          profileId: user.id,
          providers: [],
        },
      });
    if (path === '/api/guest') return route.fulfill({ json: { id: user.id } });
    if (path === '/api/progress')
      return route.fulfill({ json: { completedTextIds: [], lastStartedTextId: null } });
    return route.fulfill({ status: 404, json: { message: 'Unexpected fixture request' } });
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('typica.cookie-notice.v1', '1'));
});

test('preserves the guest heading on wide and narrow screens', async ({ page }, testInfo) => {
  await mockIdentity(page, null);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/');
  const heading = page.locator('.home-content h1');
  await expect(heading).toHaveAccessibleName(SITE_LOCALES[0].pages.home.heading);
  await expect(heading.locator('.name')).toHaveCount(0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(heading).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: testInfo.outputPath(`home-guest-${width}.png`) });
  }
});

test('uses the localized greeting in all eight locales and displays the full name with reduced motion', async ({
  page,
}, testInfo) => {
  await mockIdentity(page, { ...user, displayName: 'Alexandria Robertson Gray' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const locale of SITE_LOCALES) {
    await page.goto(`/${locale.prefix}/`);
    const heading = page.locator('.home-content h1');
    const fullHeading = `${locale.pages.home.heading}, Alexandria Robertson Gray`;
    await expect(heading).toHaveAccessibleName(fullHeading);
    await expect(heading.locator('.typed')).toHaveCount(25);
    await expect(heading.locator('.current')).toHaveCount(0);
    expect(await page.title()).not.toContain(user.displayName);
    expect(await page.title()).not.toContain('Alexandria');
    if (locale.code === 'en')
      await page.screenshot({ path: testInfo.outputPath('home-personalized-wide-reduced.png') });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.home-content h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('home-personalized-mobile-reduced.png') });
});

test('types and greens whole name graphemes slowly, then respects a changed motion preference', async ({
  page,
}, testInfo) => {
  const name = 'e\u0301👨‍👩‍👧‍👦B';
  await mockIdentity(page, { ...user, displayName: name });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-10-13T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-13T12:00:01Z'));
  const session = page.waitForResponse('**/api/auth/session');
  await page.goto('/en/');
  await (await session).finished();
  await page.clock.runFor(32);
  const heading = page.locator('.home-content h1');
  await expect(heading).toHaveAccessibleName(`${SITE_LOCALES[0].pages.home.heading}, ${name}`);
  await expect(heading.locator('.typed')).toHaveCount(0);
  await expect(heading.locator('.character')).toHaveCount(3);
  await expect(heading.locator('.character').nth(1)).toHaveCSS('visibility', 'hidden');
  await page.clock.runFor(400);
  await expect(heading.locator('.typed')).toHaveText(['e\u0301']);
  await expect(heading.locator('.character').nth(0)).toHaveCSS('visibility', 'visible');
  await expect(heading.locator('.character').nth(1)).toHaveCSS('visibility', 'hidden');
  await page.clock.runFor(220);
  await expect(heading.locator('.typed')).toHaveText(['e\u0301', '👨‍👩‍👧‍👦']);
  await page.screenshot({
    path: testInfo.outputPath('home-personalized-typing.png'),
    animations: 'disabled',
  });
  const motionChanged = page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => resolve(), {
          once: true,
        }),
      ),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await motionChanged;
  await page.clock.runFor(32);
  await expect(heading.locator('.typed')).toHaveText(['e\u0301', '👨‍👩‍👧‍👦', 'B']);
  await expect(heading.locator('.current')).toHaveCount(0);
  const colors = await heading
    .locator('.typed')
    .evaluateAll((letters) => letters.map((letter) => getComputedStyle(letter).color));
  expect(new Set(colors).size).toBe(1);
  expect(colors[0]).not.toBe('rgba(0, 0, 0, 0)');
  await expect(heading).toHaveAccessibleName(`${SITE_LOCALES[0].pages.home.heading}, ${name}`);
});

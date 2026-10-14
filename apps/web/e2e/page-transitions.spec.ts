import { expect, test, type Page } from '@playwright/test';

type TransitionRecord = {
  direction: string | undefined;
  ready: boolean;
  error?: string;
  animations: Animation[];
};

declare global {
  interface Window {
    pageMotion: { freezeNext: boolean; transitions: TransitionRecord[] };
  }
}

// Observe and pause the browser's real snapshots, without replacing the transition itself.
async function observeTransitions(page: Page) {
  await page.addInitScript(() => {
    window.pageMotion = { freezeNext: false, transitions: [] };
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      const freeze = window.pageMotion.freezeNext;
      window.pageMotion.freezeNext = false;
      const record: TransitionRecord = {
        direction: document.documentElement.dataset['pageTransition'],
        ready: false,
        animations: [],
      };
      window.pageMotion.transitions.push(record);
      void transition.ready.then(
        () => {
          record.animations = document
            .getAnimations()
            .filter(
              (animation) =>
                animation instanceof CSSAnimation && animation.animationName.startsWith('page-'),
            );
          if (freeze) {
            for (const animation of record.animations) {
              animation.pause();
              animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
            }
          }
          record.ready = true;
        },
        (error: unknown) => {
          record.error = String(error);
        },
      );
      return transition;
    };
  });
}

async function settled(page: Page) {
  await expect(page.locator('html')).not.toHaveAttribute('data-page-transition', /.+/);
}

async function transitionCount(page: Page) {
  return page.evaluate(() => window.pageMotion.transitions.length);
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const pseudo = (name: string) => {
      const style = getComputedStyle(document.documentElement, `::view-transition-${name}`);
      const matrix = new DOMMatrixReadOnly(style.transform);
      return {
        x: matrix.m41,
        y: matrix.m42,
        height: Number.parseFloat(style.height),
        animation: style.animationName,
        display: style.display,
      };
    };
    const record = window.pageMotion.transitions.at(-1)!;
    return {
      direction: record.direction,
      old: pseudo('old(root)'),
      next: pseudo('new(root)'),
      viewport: innerHeight,
      overflow: document.documentElement.scrollWidth > innerWidth,
      keyframes: record.animations.map((animation) => ({
        name: (animation as CSSAnimation).animationName,
        transforms: (animation.effect as KeyframeEffect)
          .getKeyframes()
          .map((frame) => frame['transform']),
      })),
      chrome: ['typica-brand', 'typica-rail', 'typica-language', 'typica-version'].map((name) => ({
        name,
        group: pseudo(`group(${name})`),
        old: pseudo(`old(${name})`),
        next: pseudo(`new(${name})`),
      })),
    };
  });
}

for (const screen of [
  { name: 'desktop light', viewport: { width: 1440, height: 1024 }, theme: 'light' },
  { name: 'mobile dark', viewport: { width: 390, height: 844 }, theme: 'dark' },
] as const) {
  test(`native page slides move one viewport and keep chrome still on ${screen.name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(screen.viewport);
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: screen.theme });
    await page.addInitScript((theme) => localStorage.setItem('typica.theme', theme), screen.theme);
    await observeTransitions(page);
    await page.goto('/en/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', screen.theme);
    const chromeBefore = await Promise.all(
      ['app-navigation .brand:visible', 'app-navigation .rail:visible'].map((selector) =>
        page.locator(selector).boundingBox(),
      ),
    );
    for (const destination of [
      { selector: '.test-action', path: '/en/test/', direction: 'down' },
      { selector: '.account-button:visible', path: '/en/account/', direction: 'down' },
      { selector: 'app-brand:visible a', path: '/en/', direction: 'up' },
    ]) {
      await settled(page);
      const count = await transitionCount(page);
      await page.evaluate(() => (window.pageMotion.freezeNext = true));
      await page.locator(destination.selector).click();
      await expect(page).toHaveURL(new RegExp(`${destination.path}$`));
      await expect
        .poll(() =>
          page.evaluate((index) => {
            const record = window.pageMotion.transitions[index];
            return record?.error ?? record?.ready;
          }, count),
        )
        .toBe(true);
      const frame = await snapshot(page);
      expect(frame.direction).toBe(destination.direction);
      const sign = destination.direction === 'down' ? 1 : -1;
      expect(frame.old.y).toBeCloseTo((-sign * frame.viewport) / 2, 1);
      expect(frame.next.y).toBeCloseTo((sign * frame.viewport) / 2, 1);
      expect(Math.abs(frame.next.y - frame.old.y)).toBeCloseTo(frame.viewport, 1);
      expect(frame.old.height).toBe(frame.viewport);
      expect(frame.next.height).toBe(frame.viewport);
      expect(frame.keyframes).toHaveLength(2);
      expect(frame.keyframes.flatMap((animation) => animation.transforms)).toEqual(
        expect.arrayContaining([
          `translateY(${sign * frame.viewport}px)`,
          `translateY(${-sign * frame.viewport}px)`,
        ]),
      );
      expect(frame.overflow).toBe(false);
      for (const fixed of frame.chrome) {
        expect(fixed.group.animation).toBe('none');
        expect(fixed.next.animation).toBe('none');
        expect(fixed.next.x).toBe(0);
        expect(fixed.next.y).toBe(0);
        expect(fixed.old.display).toBe('none');
      }
      for (const [index, fixed] of frame.chrome.slice(0, 2).entries()) {
        expect(fixed.group.x).toBeCloseTo(chromeBefore[index]!.x, 1);
        expect(fixed.group.y).toBeCloseTo(chromeBefore[index]!.y, 1);
      }
      await page.screenshot({
        path: testInfo.outputPath(`midpoint-${destination.path.split('/')[2] || 'home'}.png`),
      });
      await page.evaluate(() => {
        for (const animation of window.pageMotion.transitions.at(-1)!.animations) animation.play();
      });
      await settled(page);
    }
  });
}

test('rapid navigation and interrupted browser history leave the latest destination visible', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeTransitions(page);
  await page.goto('/en/');
  await page.evaluate(() => {
    // These clicks deliberately happen before earlier snapshot callbacks can run.
    for (const selector of [
      '.timed-test-button',
      '.account-button',
      'app-brand a',
      '.timed-test-button',
    ]) {
      document.querySelector<HTMLAnchorElement>(selector)!.click();
    }
  });
  await expect(page).toHaveURL(/\/en\/test\/$/);
  await settled(page);
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  await expect(page.locator('app-account-page')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/en\/test\/$/);
  await settled(page);
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  await expect(page.locator('.home-page')).toHaveCount(0);
  await page.goBack();
  await settled(page);
  await expect(page.locator('.home-page')).toBeVisible();
  await page.goForward();
  await settled(page);
  await expect(page.locator('app-timed-test-page')).toBeVisible();
});

test('slides preserve practice progress and a same-page locale change does not slide', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeTransitions(page);
  await page.goto('/en/practice/');
  const input = page.locator('app-typing-page .capture');
  await expect(input).toBeEditable();
  const target = (await page.locator('app-typing-page .exercise .letter').allTextContents())
    .join('')
    .slice(0, 3);
  await input.pressSequentially(target);
  await expect(input).toHaveValue(target);
  const text = await page.locator('app-typing-page .exercise').textContent();
  await page.locator('.account-button:visible').click();
  await settled(page);
  await page.locator('.practice-button:visible').click();
  await settled(page);
  await expect(input).toHaveValue(target);
  expect(await page.locator('app-typing-page .exercise').textContent()).toBe(text);
  expect(await transitionCount(page)).toBe(2);
  await page.locator('.interface-languages summary').click();
  await page
    .locator('.interface-languages')
    .getByRole('link', { name: 'Deutsch', exact: true })
    .click();
  await expect(page).toHaveURL(/\/de\/practice\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(input).toHaveValue(target);
  expect(await transitionCount(page)).toBe(2);
  await settled(page);
});

test('the page-transition switch disables motion and persists across reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeTransitions(page);
  await page.goto('/en/');
  await page.locator('.settings-button:visible').click();
  const settings = page.locator('app-settings-panel dialog[open]');
  await settings.getByRole('tab', { name: 'Appearance', exact: true }).click();
  const setting = settings.locator('#page-transitions');
  await expect(setting).toBeChecked();
  await setting.uncheck();
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!).pageTransitions),
    )
    .toBe(false);
  await page.locator('app-settings-panel dialog[open] .done').click();
  await page.locator('.test-action').click();
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  expect(await transitionCount(page)).toBe(0);
  await page.reload();
  await page.locator('.account-button:visible').click();
  await expect(page.locator('app-account-page')).toBeVisible();
  expect(await transitionCount(page)).toBe(0);
  await page.locator('.settings-button:visible').click();
  await settings.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await expect(setting).not.toBeChecked();
});

test('reduced-motion preference bypasses page snapshots', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeTransitions(page);
  await page.goto('/en/');
  await page.locator('.test-action').click();
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  await page.locator('.account-button:visible').click();
  await expect(page.locator('app-account-page')).toBeVisible();
  expect(await transitionCount(page)).toBe(0);
  await settled(page);
});

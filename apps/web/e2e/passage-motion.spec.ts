import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

declare global {
  interface Window {
    passageRuns: {
      animation: Animation;
      element: HTMLElement;
      frames: Keyframe[];
      options: KeyframeAnimationOptions;
      text: string;
    }[];
    exerciseClones: number;
    originalPracticeField: HTMLTextAreaElement;
  }
}

async function observe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
    Math.random = () => 0;
    window.passageRuns = [];
    window.exerciseClones = 0;
    const clone = Node.prototype.cloneNode;
    Node.prototype.cloneNode = function (deep) {
      if (this instanceof Element && this.matches('.exercise')) window.exerciseClones++;
      return clone.call(this, deep);
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (
        this.matches('.exercise,.passage-snapshot') &&
        JSON.stringify(frames).includes('translateX(')
      ) {
        window.passageRuns.push({
          animation,
          element: this as HTMLElement,
          frames: frames as Keyframe[],
          options: options as KeyframeAnimationOptions,
          text: this.textContent ?? '',
        });
        animation.pause();
      }
      return animation;
    };
  });
}

async function finish(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.passageRuns.forEach((run) => {
      if (run.animation.playState !== 'idle') run.animation.finish();
    }),
  );
  await expect(page.locator('.passage-snapshot')).toHaveCount(0);
  await expect(page.locator('[data-passage-motion]')).toHaveCount(0);
}

async function customText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  await page.locator('#custom-tab').click();
  await page.locator('#custom-text').fill(text);
  await page.locator('.apply').click();
  await expect(page.locator('.capture')).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await observe(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

for (const viewport of [
  { width: 1440, height: 960 },
  { width: 390, height: 844 },
]) {
  test(`moves the entire passage across the clipped field at ${viewport.width}px without replacing input`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/en/practice/');
    await expect(page.locator('.exercise')).toBeVisible();
    expect(await page.evaluate(() => window.passageRuns.length)).toBe(0);
    const oldText = await page.locator('.exercise').textContent();
    const oldScroll = await page.locator('.exercise').evaluate((element) => {
      element.scrollTop = 60;
      return element.scrollTop;
    });
    await page
      .locator('.capture')
      .evaluate((element) => (window.originalPracticeField = element as HTMLTextAreaElement));
    await page.locator('.random-text-button').click();
    await expect.poll(() => page.evaluate(() => window.passageRuns.length)).toBe(2);
    const frames = await page.evaluate(() =>
      window.passageRuns.map((run) => ({
        id: run.animation.id,
        frames: run.frames,
        options: run.options,
        text: run.text,
      })),
    );
    expect(frames[0].text).toBe(oldText);
    expect(frames[1].text).not.toBe(oldText);
    expect(frames.map((run) => run.id)).toEqual(['passage-out', 'passage-in']);
    const width = await page
      .locator('.passage-viewport')
      .evaluate((element) => element.clientWidth);
    expect(frames[0].frames.at(-1)!.transform).toBe(`translateX(${-width}px)`);
    expect(frames[1].frames[0].transform).toBe(`translateX(${width}px)`);
    expect(frames[1].options.delay).toBe(frames[0].options.duration);
    const snapshot = page.locator('.passage-snapshot');
    await expect(snapshot).toHaveAttribute('aria-hidden', 'true');
    expect(await snapshot.evaluate((element) => (element as HTMLElement).inert)).toBe(true);
    expect(await snapshot.evaluate((element) => element.scrollTop)).toBe(oldScroll);
    await expect(
      snapshot.locator('.exercise,.letter,.typing-caret,.current,.caret-target,[id],[data-testid]'),
    ).toHaveCount(0);
    await expect(page.locator('.exercise')).toHaveCount(1);
    await expect(page.locator('.typing-caret')).toHaveCount(1);
    expect(
      await page
        .locator('.capture')
        .evaluate((element) => element === window.originalPracticeField),
    ).toBe(true);
    await expect(page.locator('.capture')).toBeFocused();
    await page.evaluate(
      () =>
        (window.passageRuns[0].animation.currentTime =
          Number(window.passageRuns[0].options.duration) / 2),
    );
    await page.screenshot({ path: `.local/preview-passage-exit-${viewport.width}.png` });
    await page.evaluate(() => {
      window.passageRuns[0].animation.currentTime =
        Number(window.passageRuns[0].options.duration) - 0.01;
      window.passageRuns[1].animation.currentTime = Number(window.passageRuns[1].options.delay);
    });
    const edge = await page.locator('.passage-viewport').boundingBox();
    const exiting = await snapshot.boundingBox();
    const entering = await page.locator('.exercise').boundingBox();
    expect(exiting!.x + exiting!.width).toBeLessThanOrEqual(edge!.x);
    expect(entering!.x).toBeGreaterThanOrEqual(edge!.x + edge!.width);
    await page.evaluate(() => {
      window.passageRuns[0].animation.finish();
      window.passageRuns[1].animation.currentTime =
        Number(window.passageRuns[1].options.delay) +
        Number(window.passageRuns[1].options.duration) / 2;
    });
    await page.screenshot({ path: `.local/preview-passage-entry-${viewport.width}.png` });
    await finish(page);
    await expect(page.locator('.exercise')).toHaveCSS('transform', 'none');
  });
}

test('animates accepted language replacement and leaves canceled language changes untouched', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await customText(page, 'abcdef');
  await finish(page);
  await page.keyboard.insertText('a');
  await page.evaluate(() => {
    window.passageRuns = [];
    window.exerciseClones = 0;
  });
  await chooseLanguage(page, 'ru');
  const confirmation = page.locator('app-reset-confirm-dialog dialog[open]');
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.capture')).toHaveValue('a');
  expect(await page.evaluate(() => window.passageRuns.length)).toBe(0);
  expect(await page.evaluate(() => window.exerciseClones)).toBe(0);
  await chooseLanguage(page, 'ru');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.passageRuns.length)).toBe(2);
  expect(await page.evaluate(() => window.passageRuns[0].text)).toBe('abcdef');
  await expect(page.locator('.snapshot-correct')).toHaveText('a');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.capture')).toHaveValue('');
  await finish(page);
});

test('typing and same-text restarts do not clone or fly; rapid changes, IME and resize clean up', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await customText(page, '123456789');
  await finish(page);
  await page.evaluate(() => {
    window.passageRuns = [];
    window.exerciseClones = 0;
  });
  await page.keyboard.insertText('12');
  expect(await page.evaluate(() => window.passageRuns.length)).toBe(0);
  expect(await page.evaluate(() => window.exerciseClones)).toBe(0);
  await expect(page.locator('.capture')).toHaveValue('12');
  await page.locator('.restart').click();
  await page
    .locator('app-reset-confirm-dialog dialog[open]')
    .getByRole('button', { name: 'Reset and continue', exact: true })
    .click();
  expect(await page.evaluate(() => window.passageRuns.length)).toBe(0);
  await page.locator('.random-text-button').click();
  await expect.poll(() => page.evaluate(() => window.passageRuns.length)).toBe(2);
  await page.locator('.random-text-button').click();
  await expect.poll(() => page.evaluate(() => window.passageRuns.length)).toBe(4);
  await expect(page.locator('.passage-snapshot')).toHaveCount(1);
  expect(
    await page.evaluate(() =>
      window.passageRuns.slice(0, 2).every((run) => run.animation.playState === 'idle'),
    ),
  ).toBe(true);
  await page.locator('.capture').dispatchEvent('compositionstart');
  await expect(page.locator('.passage-snapshot')).toHaveCount(0);
  await expect(page.locator('[data-passage-motion]')).toHaveCount(0);
  await page.locator('.capture').dispatchEvent('compositionend');
  await page.locator('.random-text-button').click();
  await expect(page.locator('.passage-snapshot')).toHaveCount(1);
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(page.locator('.passage-snapshot')).toHaveCount(0);
  await expect(page.locator('.exercise')).toHaveCSS('transform', 'none');
  await page.locator('.random-text-button').click();
  await expect(page.locator('.passage-snapshot')).toHaveCount(1);
  await page.locator('.card').dispatchEvent('wheel', { deltaY: 10 });
  await expect(page.locator('.passage-snapshot')).toHaveCount(0);
  await page.locator('.random-text-button').click();
  await expect(page.locator('.passage-snapshot')).toHaveCount(1);
  await page.locator('.history-button:visible').click();
  await expect(page.locator('app-history-page')).toBeVisible();
  await expect(page.locator('.passage-snapshot')).toHaveCount(0);
});

for (const disabled of ['reduced-motion', 'setting']) {
  test(`replaces passages instantly with ${disabled}`, async ({ page }) => {
    if (disabled === 'reduced-motion') await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() =>
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false })),
      );
    await page.goto('/en/practice/');
    const original = await page.locator('.exercise').textContent();
    await page.locator('.random-text-button').click();
    await expect(page.locator('.exercise')).not.toHaveText(original!);
    expect(await page.evaluate(() => window.passageRuns.length)).toBe(0);
    expect(await page.evaluate(() => window.exerciseClones)).toBe(0);
    await expect(page.locator('.passage-snapshot')).toHaveCount(0);
  });
}

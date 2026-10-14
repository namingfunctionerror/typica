import { expect, test, type Page } from '@playwright/test';

const progress = (page: Page) =>
  page.getByRole('button', {
    name: 'Switch progress between characters and completed words',
    exact: true,
  });
const speed = (page: Page) => page.getByRole('button', { name: 'Switch speed units', exact: true });
const value = (page: Page) => page.getByRole('textbox', { name: 'Typing input', exact: true });

async function practice(page: Page): Promise<void> {
  await page.goto('/en/practice/');
  const notice = page.getByRole('button', { name: 'Got it', exact: true });
  if (await notice.isVisible()) await notice.click();
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog[open]');
  await editor.locator('#custom-tab').click();
  await editor.locator('textarea').fill('one two three four five six');
  await editor.locator('.apply').click();
  await expect(value(page)).toBeFocused();
}

test.use({ reducedMotion: 'no-preference' });

test('plain pointer controls switch saved units while the input and timer keep running', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1127, height: 680 });
  await practice(page);
  await page.clock.install();
  await page.keyboard.insertText('on');
  await page.clock.runFor(1000);
  await expect(page.getByTestId('progress')).toHaveText('2 / 27');
  await speed(page).hover();
  for (const button of [speed(page), progress(page)]) {
    await button.hover();
    await expect(button).toHaveCSS('cursor', 'pointer');
    await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(button).toHaveCSS('padding', '0px');
    await expect(button).toHaveCSS('border-width', '0px');
    await expect(button).toHaveCSS('text-decoration-line', 'underline');
  }
  await progress(page).click();
  await expect(page.getByTestId('progress')).toHaveText('0 / 6');
  await expect(value(page)).toBeFocused();
  await speed(page).click();
  await expect(speed(page).locator('.metric-value:not(.metric-leave)')).toHaveText('words/min');
  expect(Number(await page.getByTestId('speed').innerText())).toBeGreaterThan(0);
  await expect(value(page)).toHaveValue('on');
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  const elapsedBefore = (await page.getByTestId('time').innerText())
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0);
  await page.keyboard.insertText('e ');
  await page.clock.runFor(1000);
  await expect(value(page)).toHaveValue('one ');
  await expect(page.getByTestId('progress')).toHaveText('1 / 6');
  const elapsedAfter = (await page.getByTestId('time').innerText())
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0);
  expect(elapsedAfter - elapsedBefore).toBeGreaterThanOrEqual(1);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!)),
  ).toMatchObject({ speedUnit: 'wpm', progressUnit: 'words' });
  const speedFont = await speed(page).evaluate((element) => getComputedStyle(element).fontSize);
  expect(speedFont).toBe(
    await page.locator('.errors').evaluate((element) => getComputedStyle(element).fontSize),
  );
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: testInfo.outputPath('plain-metric-units-1127.png'),
    animations: 'disabled',
  });
});

test('keyboard activation retains the focused button without changing the active session', async ({
  page,
}) => {
  await practice(page);
  await page.keyboard.insertText('one ');
  await progress(page).focus();
  await progress(page).press('Enter');
  await expect(progress(page)).toBeFocused();
  await expect(page.getByTestId('progress')).toHaveText('1 / 6');
  await speed(page).focus();
  await speed(page).press('Space');
  await expect(speed(page)).toBeFocused();
  await expect(speed(page).locator('.metric-value:not(.metric-leave)')).toHaveText('words/min');
  await expect(value(page)).toHaveValue('one ');
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('rolls both labels downward only on a mode change and keeps a single exposed metric', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const nativeAnimate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = nativeAnimate.call(this, keyframes, options);
      if (this.closest('app-metric-toggle')) animation.pause();
      return animation;
    };
  });
  await practice(page);
  expect(
    await progress(page).evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await page.keyboard.insertText('on');
  expect(
    await progress(page).evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await progress(page).click();
  await expect
    .poll(() =>
      progress(page).evaluate((element) => element.getAnimations({ subtree: true }).length),
    )
    .toBe(2);
  const frames = await progress(page).evaluate((element) =>
    element.getAnimations({ subtree: true }).map((animation) => {
      const effect = animation.effect as KeyframeEffect;
      return {
        departing: (effect.target as HTMLElement).classList.contains('metric-leave'),
        transforms: effect.getKeyframes().map((frame) => frame.transform),
      };
    }),
  );
  expect(frames.find((frame) => !frame.departing)!.transforms).toEqual([
    'translateY(-100%)',
    'translateY(0px)',
  ]);
  expect(frames.find((frame) => frame.departing)!.transforms).toEqual([
    'translateY(0px)',
    'translateY(100%)',
  ]);
  await expect(page.getByTestId('progress')).toHaveCount(1);
  await expect(page.getByTestId('progress')).toHaveText('0 / 6');
  await expect(progress(page).locator('.metric-leave')).toHaveAttribute('aria-hidden', 'true');
  await speed(page).click();
  await expect
    .poll(() => speed(page).evaluate((element) => element.getAnimations({ subtree: true }).length))
    .toBe(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(progress(page).locator('.metric-leave')).toHaveCount(0);
  await expect(speed(page).locator('.metric-leave')).toHaveCount(0);
});

for (const reducedMotion of [true, false]) {
  test(`updates immediately with ${reducedMotion ? 'reduced motion' : 'navigation animations disabled'}`, async ({
    page,
  }) => {
    if (reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() =>
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false })),
      );
    await practice(page);
    await page.keyboard.insertText('on');
    await progress(page).click();
    await speed(page).click();
    await expect(page.getByTestId('progress')).toHaveText('0 / 6');
    await expect(speed(page)).toHaveText('words/min');
    await expect(progress(page).locator('.metric-leave')).toHaveCount(0);
    await expect(speed(page).locator('.metric-leave')).toHaveCount(0);
    expect(
      await progress(page).evaluate((element) => element.getAnimations({ subtree: true }).length),
    ).toBe(0);
    await expect(value(page)).toHaveValue('on');
  });
}

test('rapid unit changes leave no stale labels and do not restart the exercise', async ({
  page,
}) => {
  await practice(page);
  await page.keyboard.insertText('one ');
  await progress(page).focus();
  for (let index = 0; index < 5; index++) {
    await progress(page).press('Enter');
    expect(await progress(page).locator('.metric-leave').count()).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('progress')).toHaveCount(1);
  }
  await expect(page.getByTestId('progress')).toHaveText('1 / 6');
  await expect(progress(page).locator('.metric-leave')).toHaveCount(0);
  await expect(value(page)).toHaveValue('one ');
  await expect(progress(page)).toBeFocused();
});

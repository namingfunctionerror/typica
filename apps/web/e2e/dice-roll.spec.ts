import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
    (window as any).diceRolls = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.matches('app-dice-roll .spin')) (window as any).diceRolls.push(animation);
      return animation;
    };
  });
});

test('rolls 2–4 complete turns for mouse and keyboard activation and keeps the random final face', async ({
  page,
}, testInfo) => {
  await page.goto('/en/practice/');
  const button = page.locator('.random-text-button');
  const cube = button.locator('.cube');
  const spin = button.locator('.spin');
  await page.evaluate(() => (Math.random = () => 0.9999));
  await expect(button.locator('app-dice-roll')).toHaveAttribute('data-face', '5');
  await expect(button.locator('app-dice-roll')).toHaveCSS('width', '16px');
  await expect(button.locator('app-dice-roll')).toHaveCSS('height', '16px');
  await expect(cube).toHaveCSS('transform-style', 'preserve-3d');
  await expect(cube.locator('.face')).toHaveCount(6);
  await expect(cube.locator('[data-side="front"] circle')).toHaveCount(5);
  expect(await page.evaluate(() => (window as any).diceRolls.length)).toBe(0);
  await button.click();
  await expect(page.locator('.capture')).toBeFocused();
  await expect.poll(() => page.evaluate(() => (window as any).diceRolls.length)).toBe(1);
  const roll = await spin.evaluate((element) => {
    const animation = element.getAnimations()[0];
    const frames = (animation.effect as KeyframeEffect).getKeyframes();
    return { duration: animation.effect!.getTiming().duration, end: frames.at(-1)!.transform };
  });
  expect(Number(roll.duration)).toBeGreaterThanOrEqual(900);
  expect(Number(roll.duration)).toBeLessThanOrEqual(1100);
  expect(roll.end).toMatch(/rotate3d\(-?1, -?1, 0, (720|1080|1440)deg\)/);
  await button.evaluate((element) => {
    for (const animation of element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.id.startsWith('dice-'))) {
      animation.pause();
      animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.05;
    }
  });
  const bounds = (await button.boundingBox())!;
  await page.screenshot({
    path: testInfo.outputPath('dice-in-volume.png'),
    clip: {
      x: bounds.x - 10,
      y: bounds.y - 10,
      width: bounds.width + 20,
      height: bounds.height + 20,
    },
    scale: 'device',
  });
  await button.focus();
  await button.press('Enter');
  await expect(page.locator('.capture')).toBeFocused();
  await button.focus();
  await button.press('Space');
  await expect.poll(() => page.evaluate(() => (window as any).diceRolls.length)).toBe(3);
  expect(
    await spin.evaluate(
      (element) =>
        element.getAnimations().filter((animation) => animation.id === 'dice-roll').length,
    ),
  ).toBe(1);
  await expect
    .poll(() =>
      button.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) => animation.id.startsWith('dice-')).length,
      ),
    )
    .toBe(0);
  await expect(button.locator('app-dice-roll')).toHaveAttribute('data-face', '6');
  expect(
    await cube.evaluate((element) => {
      const pose = new DOMMatrix(getComputedStyle(element).transform);
      const front = [...element.querySelectorAll('.face')].find(
        (face) => pose.multiply(new DOMMatrix(getComputedStyle(face).transform)).m33 > 0.99,
      );
      return front?.querySelectorAll('circle').length;
    }),
  ).toBe(6);
  expect(await cube.evaluate((element) => (element as HTMLElement).style.transform)).toBe(
    'rotateX(90deg) rotateY(0deg)',
  );
});

test('keeps reset protection and rolls only after confirming a new random text', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  const field = page.locator('.capture');
  const text = await page.locator('.exercise').innerText();
  await field.focus();
  await page.keyboard.insertText(text.slice(0, 2));
  await page.locator('.random-text-button').click();
  const confirmation = page.locator('app-reset-confirm-dialog dialog');
  await expect(confirmation).toBeVisible();
  expect(await page.evaluate(() => (window as any).diceRolls.length)).toBe(0);
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(field).toHaveValue(text.slice(0, 2));
  expect(await page.evaluate(() => (window as any).diceRolls.length)).toBe(0);
  await page.locator('.random-text-button').click();
  await confirmation.locator('.primary').click();
  await expect.poll(() => page.evaluate(() => (window as any).diceRolls.length)).toBe(1);
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
});

for (const preference of ['reduced motion', 'disabled page animations']) {
  test(`keeps a static die with ${preference}`, async ({ page }) => {
    if (preference === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() =>
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false })),
      );
    await page.goto('/en/practice/');
    await page.evaluate(() => (Math.random = () => 0.9999));
    await page.locator('.random-text-button').click();
    expect(await page.evaluate(() => (window as any).diceRolls.length)).toBe(0);
    await expect(page.locator('.capture')).toBeFocused();
    await expect(page.locator('app-dice-roll')).toHaveAttribute('data-face', '6');
    expect(
      await page
        .locator('app-dice-roll .cube')
        .evaluate((element) => (element as HTMLElement).style.transform),
    ).toBe('rotateX(90deg) rotateY(0deg)');
  });
}

test('begins rapid rerolls from the painted pose and settles without snapping to the initial face', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.evaluate(() => (Math.random = () => 0.9999));
  const button = page.locator('.random-text-button');
  await button.click();
  const painted = await button.evaluate((element) => {
    for (const animation of element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.id.startsWith('dice-'))) {
      animation.pause();
      animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.1;
    }
    const spin = new DOMMatrix(getComputedStyle(element.querySelector('.spin')!).transform);
    const pose = new DOMMatrix(getComputedStyle(element.querySelector('.cube')!).transform);
    return spin.multiply(pose).toString();
  });
  await button.click();
  const start = await button
    .locator('.cube')
    .evaluate(
      (element) =>
        (element.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].transform,
    );
  const startDifference = await page.evaluate(
    ({ start, painted }) => {
      const actual = Array.from(new DOMMatrix(start).toFloat64Array());
      const expected = Array.from(new DOMMatrix(painted).toFloat64Array());
      return Math.max(...actual.map((value, index) => Math.abs(value - expected[index])));
    },
    { start, painted },
  );
  // Browser keyframe serialization rounds matrix coefficients to six significant digits.
  expect(startDifference).toBeLessThan(0.00001);
  const beforeFinish = await button.evaluate((element) => {
    for (const animation of element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.id.startsWith('dice-'))) {
      animation.pause();
      animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.9999999;
    }
    const spin = new DOMMatrix(getComputedStyle(element.querySelector('.spin')!).transform);
    const pose = new DOMMatrix(getComputedStyle(element.querySelector('.cube')!).transform);
    const matrix = spin.multiply(pose);
    element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.id.startsWith('dice-'))
      .forEach((animation) => animation.finish());
    return Array.from(matrix.toFloat64Array());
  });
  await expect
    .poll(() =>
      button.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) => animation.id.startsWith('dice-')).length,
      ),
    )
    .toBe(0);
  const settled = await button
    .locator('.cube')
    .evaluate((element) =>
      Array.from(new DOMMatrix(getComputedStyle(element).transform).toFloat64Array()),
    );
  settled.forEach((value, index) => expect(value).toBeCloseTo(beforeFinish[index], 4));
  await expect(button.locator('app-dice-roll')).toHaveAttribute('data-face', '6');
});

import { expect, test, type Locator, type Page } from '@playwright/test';

const topTab = (page: Page) => page.locator('app-pull-tab.keyboard-handle button');
const numpadTab = (page: Page) => page.locator('app-pull-tab.numpad-handle button');
const settingsTab = (page: Page) => page.locator('app-pull-tab.settings-handle button');
const capture = (page: Page) => page.locator('.capture');
const keycap = (page: Page) => page.locator('.main-keyboard [data-code="ShiftLeft"] .keycap');

interface MotionSample {
  time: number;
  x: number;
  y: number;
  width: number;
  right: number;
  workspaceY: number;
}

async function settle(page: Page): Promise<void> {
  await page.locator('.keyboard-sheet').evaluate(async (sheet) => {
    await Promise.all(sheet.getAnimations().map((animation) => animation.finished));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
}

async function sampleHover(page: Page, tab: Locator, surface: Locator): Promise<MotionSample[]> {
  await page.mouse.move(20, 20);
  const bounds = (await tab.boundingBox())!;
  // Start recording before hover; locator resolution may otherwise let the mouse
  // move first and capture an already-partially-revealed position as the baseline.
  const sampling = await surface.evaluateHandle((element) => ({
    completed: new Promise<MotionSample[]>((resolve) => {
      const samples: MotionSample[] = [];
      const started = performance.now();
      const record = () => {
        const bounds = element.getBoundingClientRect();
        const time = performance.now() - started;
        samples.push({
          time,
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          right: bounds.right,
          workspaceY: document.querySelector('.workspace')!.getBoundingClientRect().y,
        });
        if (time < 1350) requestAnimationFrame(record);
        else resolve(samples);
      };
      record();
    }),
  }));
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  const samples = await sampling.evaluate(({ completed }) => completed);
  await sampling.dispose();
  return samples;
}

function expectHeldPeek(samples: MotionSample[], property: 'y' | 'width', direction = 1): void {
  const baseline = samples[0][property];
  const distances = samples.map((sample) => (sample[property] - baseline) * direction);
  expect(Math.max(...distances)).toBeGreaterThan(10);
  expect(Math.max(...distances)).toBeLessThan(40);
  const lateSamples = samples.filter((sample) => sample.time > 800);
  expect(lateSamples.length).toBeGreaterThan(10);
  const lateDistances = lateSamples.map((sample) => (sample[property] - baseline) * direction);
  expect(Math.min(...lateDistances)).toBeGreaterThan(10);
  expect(Math.max(...lateDistances) - Math.min(...lateDistances)).toBeLessThan(1);
  let excursions = 0;
  let revealed = false;
  for (const distance of distances) {
    if (distance > 1 && !revealed) excursions += 1;
    revealed = distance > 1;
  }
  expect(excursions).toBe(1);
  const workspacePositions = samples.map((sample) => sample.workspaceY);
  expect(Math.max(...workspacePositions) - Math.min(...workspacePositions)).toBeLessThan(1);
}

async function leavePeek(
  page: Page,
  surface: Locator,
  property: 'y' | 'width',
  baseline: number,
): Promise<void> {
  await page.mouse.move(20, 20);
  await expect
    .poll(async () => Math.abs((await surface.boundingBox())![property] - baseline))
    .toBeLessThan(1);
}

async function dragTab(
  page: Page,
  tab: Locator,
  xDistance: number,
  yDistance: number,
): Promise<void> {
  const bounds = (await tab.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + xDistance, y + yDistance, { steps: 12 });
  await page.mouse.up();
  // Include the compatibility click before asserting the final expanded state.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en/practice/');
});

test('keyboard and numpad hold their peeks until leave, repeat on reentry, and preserve typing state', async ({
  page,
}) => {
  await capture(page).focus();
  const saved = await page.evaluate(() => ({ ...localStorage }));
  const keyboardSheet = page.locator('.keyboard-sheet');
  const keyboardSamples = await sampleHover(page, topTab(page), keyboardSheet);
  expectHeldPeek(keyboardSamples, 'y', -1);
  await expect(topTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(capture(page)).toBeFocused();
  await leavePeek(page, keyboardSheet, 'y', keyboardSamples[0].y);
  expectHeldPeek(await sampleHover(page, topTab(page), keyboardSheet), 'y', -1);

  await topTab(page).click();
  await expect(topTab(page)).toHaveAttribute('aria-expanded', 'true');
  await settle(page);
  const numpadClip = page.locator('.numpad-clip');
  const numpadSamples = await sampleHover(page, numpadTab(page), numpadClip);
  expectHeldPeek(numpadSamples, 'width');
  expect(
    Math.max(...numpadSamples.map((sample) => sample.right)) - numpadSamples[0].right,
  ).toBeGreaterThan(5);
  await expect(numpadTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(capture(page)).toBeFocused();
  await leavePeek(page, numpadClip, 'width', numpadSamples[0].width);
  expectHeldPeek(await sampleHover(page, numpadTab(page), numpadClip), 'width');
  await leavePeek(page, numpadClip, 'width', numpadSamples[0].width);

  const settingsSamples = await sampleHover(page, settingsTab(page), settingsTab(page));
  for (const property of ['x', 'y', 'width'] as const) {
    expect(
      Math.max(...settingsSamples.map((sample) => sample[property])) -
        Math.min(...settingsSamples.map((sample) => sample[property])),
    ).toBeLessThan(1);
  }
  await expect(page.locator('.settings-peek')).toHaveCount(0);
  await expect(settingsTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('app-keyboard-drawer [popover]:popover-open')).toHaveCount(0);
  await expect(capture(page)).toBeFocused();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved);

  await settingsTab(page).click();
  await expect(settingsTab(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('app-keyboard-drawer [popover]:popover-open')).toHaveCount(1);
});

test('held peeks can be dragged fully open and closed by click', async ({ page }) => {
  await capture(page).focus();
  expectHeldPeek(await sampleHover(page, topTab(page), page.locator('.keyboard-sheet')), 'y', -1);
  await dragTab(page, topTab(page), 0, -220);
  await expect(topTab(page)).toHaveAttribute('aria-expanded', 'true');
  await settle(page);
  await expect(capture(page)).toBeFocused();

  const numpadClip = page.locator('.numpad-clip');
  expectHeldPeek(await sampleHover(page, numpadTab(page), numpadClip), 'width');
  await dragTab(page, numpadTab(page), 140, 0);
  await expect(numpadTab(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(numpadClip).toHaveAttribute('aria-hidden', 'false');
  await expect.poll(async () => (await numpadClip.boundingBox())!.width).toBeGreaterThan(40);
  await expect(capture(page)).toBeFocused();

  await numpadTab(page).click();
  await expect(numpadTab(page)).toHaveAttribute('aria-expanded', 'false');
  await leavePeek(page, numpadClip, 'width', 0);
  await topTab(page).click();
  await expect(topTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(capture(page)).toBeFocused();
});

test('pressed color appears immediately, fades after release, and can be pressed again mid-fade', async ({
  page,
}) => {
  await topTab(page).click();
  await settle(page);
  await capture(page).focus();
  const resting = await keycap(page).evaluate((element) => getComputedStyle(element).fill);

  await page.keyboard.down('Shift');
  await expect(page.locator('.main-keyboard [data-code="ShiftLeft"]')).toHaveClass(/pressed/);
  const pressed = await keycap(page).evaluate((element) => ({
    fill: getComputedStyle(element).fill,
    duration: getComputedStyle(element).transitionDuration,
  }));
  expect(pressed.fill).toBe('rgb(83, 170, 128)');
  expect(pressed.duration).toBe('0s');

  await page.keyboard.up('Shift');
  const fading = await keycap(page).evaluate(async (element) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    return {
      fill: getComputedStyle(element).fill,
      running: element.getAnimations().some((animation) => animation.playState === 'running'),
    };
  });
  expect(fading.running).toBe(true);
  expect(fading.fill).not.toBe(resting);
  expect(fading.fill).not.toBe(pressed.fill);

  await page.keyboard.down('Shift');
  await expect(page.locator('.main-keyboard [data-code="ShiftLeft"]')).toHaveClass(/pressed/);
  expect(await keycap(page).evaluate((element) => getComputedStyle(element).fill)).toBe(
    pressed.fill,
  );
  expect(await keycap(page).evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.keyboard.up('Shift');
  const samples = await keycap(page).evaluate(
    (element) =>
      new Promise<{ time: number; fill: string }[]>((resolve) => {
        const values: { time: number; fill: string }[] = [];
        const started = performance.now();
        const record = () => {
          const time = performance.now() - started;
          values.push({ time, fill: getComputedStyle(element).fill });
          if (time < 350) requestAnimationFrame(record);
          else resolve(values);
        };
        record();
      }),
  );
  expect(samples.some((sample) => sample.time < 180 && sample.fill !== resting)).toBe(true);
  expect(
    samples.filter((sample) => sample.time >= 280).every((sample) => sample.fill === resting),
  ).toBe(true);
  await expect(capture(page)).toBeFocused();
});

test('reduced motion disables decorative peeks and the release fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await capture(page).focus();
  const saved = await page.evaluate(() => ({ ...localStorage }));
  const keyboardSamples = await sampleHover(page, topTab(page), page.locator('.keyboard-sheet'));
  expect(
    Math.max(...keyboardSamples.map((sample) => sample.y)) -
      Math.min(...keyboardSamples.map((sample) => sample.y)),
  ).toBeLessThan(1);
  await topTab(page).click();
  const numpadSamples = await sampleHover(page, numpadTab(page), page.locator('.numpad-clip'));
  expect(numpadSamples.every((sample) => sample.width === 0)).toBe(true);
  await sampleHover(page, settingsTab(page), settingsTab(page));
  await expect(page.locator('.settings-peek')).toHaveCount(0);
  await expect(settingsTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('app-keyboard-drawer [popover]:popover-open')).toHaveCount(0);
  await expect(capture(page)).toBeFocused();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved);

  const resting = await keycap(page).evaluate((element) => getComputedStyle(element).fill);
  await page.keyboard.down('Shift');
  await expect(keycap(page)).toHaveCSS('fill', 'rgb(83, 170, 128)');
  await page.keyboard.up('Shift');
  await expect(keycap(page)).toHaveCSS('fill', resting);
  expect(await keycap(page).evaluate((element) => element.getAnimations().length)).toBe(0);
});

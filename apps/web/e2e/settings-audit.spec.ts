import { expect, test, type Page } from '@playwright/test';

const panel = (page: Page) => page.locator('app-settings-panel > dialog[open]');

async function open(page: Page): Promise<void> {
  await page.goto('/en/practice/');
  const notice = page.getByRole('button', { name: 'Got it', exact: true });
  if (await notice.isVisible()) await notice.click();
  await page.locator('.settings-button:visible').click();
  await expect(panel(page)).toBeVisible();
}

test.use({ reducedMotion: 'reduce' });

test('keeps all section examples visible and supports keyboard tab navigation', async ({
  page,
}) => {
  await open(page);
  await expect(panel(page).getByRole('tab')).toHaveCount(4);
  await expect(panel(page).getByRole('tab', { name: 'Typing', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).locator('#recover-pause-time')).toBeVisible();
  await expect(panel(page).locator('#settings-panel-typing #reset-defaults')).toBeVisible();
  await expect(panel(page).locator('app-error-demo')).toBeVisible();
  await expect(panel(page).locator('details')).toHaveCount(0);
  await panel(page).locator('#stop-on-error').uncheck();
  await expect(panel(page).locator('#merge-errors')).toBeChecked();
  await panel(page).locator('#recover-pause-time').check();
  await panel(page).getByRole('tab', { name: 'Typing', exact: true }).press('End');
  await expect(panel(page).getByRole('tab', { name: 'Metrics', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).getByRole('tab', { name: 'Metrics', exact: true })).toBeFocused();
  await expect(panel(page).locator('app-error-demo')).toHaveCount(0);
  await expect(panel(page).locator('app-metric-demo')).toHaveCount(3);
  await expect(panel(page).locator('app-metric-demo[data-kind="speed"]')).toBeVisible();
  await panel(page).locator('#show-speed').uncheck();
  await expect(panel(page).locator('app-metric-demo[data-kind="speed"]')).toBeVisible();
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).press('ArrowLeft');
  await expect(panel(page).getByRole('tab', { name: 'Appearance', exact: true })).toBeFocused();
  await expect(panel(page).locator('.font-preview')).toBeVisible();
  await expect(panel(page).locator('app-caret-preview')).toHaveCount(3);
  await expect(panel(page).locator('app-metric-demo')).toHaveCount(0);
  await panel(page).getByRole('tab', { name: 'Appearance', exact: true }).press('Home');
  await expect(panel(page).getByRole('tab', { name: 'Typing', exact: true })).toBeFocused();
  await panel(page).locator('.done').click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!)),
  ).toMatchObject({ recoverPauseTime: true, stopOnError: false, mergeErrors: true });
});

test('shares keyboard labels, order and saved values between both entry points', async ({
  page,
}) => {
  await open(page);
  await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  const global = panel(page).locator('app-keyboard-options');
  const labels = await global.locator('.toggle-row').allTextContents();
  await global.locator('#keyboard-colors').check();
  await global.locator('#keyboard-numpad').check();
  await global.getByRole('radio', { name: 'Windows', exact: true }).check();
  await panel(page).locator('.done').click();
  const handle = page.locator('app-keyboard-drawer .keyboard-handle button');
  if ((await handle.getAttribute('aria-expanded')) !== 'true') await handle.click();
  await page.locator('app-keyboard-drawer .settings-handle button').click();
  const local = page.locator('app-keyboard-drawer app-keyboard-options');
  await expect(local).toBeVisible();
  expect(await local.locator('.toggle-row').allTextContents()).toEqual(labels);
  await expect(local.locator('#keyboard-options-colors')).toBeChecked();
  await expect(local.locator('#keyboard-options-numpad')).toBeChecked();
  await expect(local.getByRole('radio', { name: 'Windows', exact: true })).toBeChecked();
  await local.locator('#keyboard-options-colors').uncheck();
  await page.locator('.settings-button:visible').click();
  await expect(panel(page).getByRole('tab', { name: 'Keyboard', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).locator('#keyboard-colors')).not.toBeChecked();
  await panel(page).locator('.done').click();
  await page.reload();
  await page.locator('.settings-button:visible').click();
  await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await expect(panel(page).locator('#keyboard-colors')).not.toBeChecked();
  await expect(panel(page).locator('#keyboard-numpad')).toBeChecked();
  await expect(panel(page).getByRole('radio', { name: 'Windows', exact: true })).toBeChecked();
});

for (const width of [1440, 390]) {
  test(`keeps the active text when changing theme and all settings fit at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/en/practice/');
    const notice = page.getByRole('button', { name: 'Got it', exact: true });
    if (await notice.isVisible()) await notice.click();
    const text = await page.locator('.exercise').innerText();
    await page.locator('.capture').focus();
    await page.keyboard.insertText(text.slice(0, 2));
    const typed = await page.locator('.capture').inputValue();
    expect(typed.length).toBeGreaterThan(0);
    await page.locator('.settings-button:visible').click();
    await panel(page).getByRole('tab', { name: 'Appearance', exact: true }).click();
    await panel(page).locator('#settings-theme').check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.capture')).toHaveValue(typed);
    for (const name of ['Typing', 'Keyboard', 'Appearance', 'Metrics']) {
      await panel(page).getByRole('tab', { name, exact: true }).click();
      expect(
        await panel(page).evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0);
      await expect(panel(page).getByRole('tab', { name, exact: true })).toBeInViewport();
    }
    await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
    await expect(panel(page).locator('.platform-preview app-keyboard')).toHaveCount(3);
    await expect(panel(page).locator('.color-preview app-keyboard')).toHaveCount(2);
    expect(await panel(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(
      0,
    );
    await panel(page).getByRole('button', { name: 'Expand: Windows', exact: true }).click();
    const preview = page.locator('app-keyboard-preview-dialog dialog[open]');
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: 'Close keyboard preview', exact: true }).click();
    await panel(page).getByRole('tab', { name: 'Typing', exact: true }).click();
    await page.screenshot({
      path: testInfo.outputPath(`settings-tabs-${width}.png`),
      animations: 'disabled',
    });
    const language = await page.locator('html').getAttribute('lang');
    await panel(page).locator('#reset-defaults').click();
    await expect(page.locator('.capture')).toHaveValue(typed);
    await expect(page.locator('.exercise')).toHaveText(text);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('lang', language!);
    await panel(page).locator('.done').click();
    await expect(page.locator('.capture')).toHaveValue(typed);
    expect(await page.evaluate(() => localStorage.getItem('typica.theme'))).toBe('dark');
  });
}

for (const language of ['en', 'ru', 'de', 'es', 'fr', 'it', 'pt', 'pt-PT']) {
  test(`localizes the compact sections without overflow in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${language}/practice/`);
    await page.locator('.settings-button:visible').click();
    await expect(panel(page).getByRole('tab')).toHaveCount(4);
    const names = await panel(page).getByRole('tab').allTextContents();
    expect(names).toHaveLength(4);
    expect(names.every((name) => !name.includes('settings.'))).toBe(true);
    for (let index = 0; index < 4; index++) {
      await panel(page).getByRole('tab').nth(index).click();
      expect(
        await panel(page).evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0);
    }
    await panel(page).getByRole('tab').nth(2).click();
    await expect(panel(page).locator('.theme-settings input')).toHaveCount(1);
    await expect(panel(page).locator('#settings-theme')).toHaveAttribute('role', 'switch');
    expect((await panel(page).locator('.theme-settings').innerText()).includes('settings.')).toBe(
      false,
    );
  });
}

test('slides one selected surface and retains a scrollable horizontal tab track on narrow screens', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  const indicator = panel(page).locator('.settings-tab-indicator');
  await expect(indicator).toHaveCSS('transition-duration', '0.22s');
  const first = (await indicator.boundingBox())!;
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).click();
  await expect
    .poll(async () => {
      const selected = (await panel(page)
        .getByRole('tab', { name: 'Metrics', exact: true })
        .boundingBox())!;
      const current = (await indicator.boundingBox())!;
      return Math.abs(current.x - selected.x);
    })
    .toBeLessThan(1);
  expect((await indicator.boundingBox())!.x).toBeGreaterThan(first.x);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(indicator).toHaveCSS('transition-duration', '0s');
  await page.setViewportSize({ width: 390, height: 844 });
  const scroll = panel(page).locator('.settings-tabs-scroll');
  expect(await scroll.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).press('Home');
  await expect(panel(page).getByRole('tab', { name: 'Typing', exact: true })).toBeInViewport();
  await panel(page).getByRole('tab', { name: 'Typing', exact: true }).press('End');
  await expect(panel(page).getByRole('tab', { name: 'Metrics', exact: true })).toBeInViewport();
  const tops = await panel(page)
    .getByRole('tab')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  expect(await panel(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(
    0,
  );
});

test('preview selections share preferences and clickable headings focus their matching controls', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1127, height: 680 });
  await open(page);
  await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await expect(panel(page).locator('#reset-defaults')).not.toBeVisible();
  const preview = panel(page).locator('.platform-options');
  await preview.getByRole('button', { name: 'Windows', exact: true }).click();
  await expect(preview.getByRole('button', { name: 'Windows', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    panel(page)
      .locator('app-keyboard-options')
      .getByRole('radio', { name: 'Windows', exact: true }),
  ).toBeChecked();
  await panel(page)
    .locator('.color-options')
    .getByRole('button', { name: 'Finger positions', exact: true })
    .press('Enter');
  await expect(panel(page).locator('#keyboard-colors')).toBeChecked();
  await preview.locator('.platform-card').first().scrollIntoViewIfNeeded();
  await page.screenshot({
    path: testInfo.outputPath('settings-keyboard-clickable-1127.png'),
    animations: 'disabled',
  });
  await panel(page).getByRole('button', { name: 'Keyboard type', exact: true }).click();
  await expect(
    panel(page)
      .locator('app-keyboard-options')
      .getByRole('radio', { name: 'Windows', exact: true }),
  ).toBeFocused();
  await panel(page).getByRole('button', { name: 'Key colors', exact: true }).click();
  await expect(panel(page).locator('#keyboard-colors')).toBeFocused();
  await panel(page)
    .locator('.color-options')
    .getByRole('button', { name: 'Plain', exact: true })
    .click();
  await expect(panel(page).locator('#keyboard-colors')).not.toBeChecked();
  await panel(page).getByRole('tab', { name: 'Typing', exact: true }).click();
  await expect(panel(page).locator('#reset-defaults')).toBeVisible();
  await expect(panel(page).locator('#reset-defaults-description')).toContainText('every section');
  await panel(page).locator('#reset-defaults').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!));
  expect(saved.keyboardPlatform).toBe('auto');
  expect(saved.keyboardColorMode).toBe('plain');
});

test('crossfades both original panels over 400ms opposite the indicator and interpolates height', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1127, height: 680 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const nativeAnimate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = nativeAnimate.call(this, keyframes, options);
      if (this.getAttribute('role') === 'tabpanel' || this.classList.contains('settings-content'))
        animation.pause();
      return animation;
    };
  });
  await open(page);
  const content = panel(page).locator('.settings-content');
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  const originalHeight = await content.evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  await panel(page).getByRole('tab', { name: 'Typing', exact: true }).press('ArrowRight');
  const incoming = panel(page).locator('#settings-panel-keyboard');
  const outgoing = panel(page).locator('#settings-panel-typing');
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(3);
  await expect(panel(page).getByRole('tabpanel')).toHaveCount(1);
  await expect(outgoing).toHaveAttribute('inert', '');
  await expect(outgoing).toHaveAttribute('aria-hidden', 'true');
  await expect(panel(page).getByRole('tab', { name: 'Keyboard', exact: true })).toBeFocused();
  const motion = await content.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) =>
        ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
          '.settings-content, [role=tabpanel]',
        ),
      )
      .map((animation) => ({
        target: ((animation.effect as KeyframeEffect).target as HTMLElement).id || 'height',
        frames: (animation.effect as KeyframeEffect).getKeyframes(),
        timing: animation.effect!.getTiming(),
      })),
  );
  expect(
    motion.every(
      (animation) =>
        animation.timing.duration === 400 &&
        animation.timing.easing === 'cubic-bezier(0.4, 0, 0.2, 1)',
    ),
  ).toBe(true);
  expect(
    motion
      .find((animation) => animation.target === 'settings-panel-keyboard')!
      .frames.map((frame) => frame.transform),
  ).toEqual(['translateX(24px)', 'translateX(0px)']);
  expect(
    motion
      .find((animation) => animation.target === 'settings-panel-typing')!
      .frames.map((frame) => frame.transform),
  ).toEqual(['translateX(0px)', 'translateX(-24px)']);
  const heights = motion
    .find((animation) => animation.target === 'height')!
    .frames.map((frame) => Number.parseFloat(String(frame.height)));
  expect(heights[0]).toBeCloseTo(originalHeight, 1);
  expect(heights[1]).not.toBe(heights[0]);
  await content.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) =>
        ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
          '.settings-content, [role=tabpanel]',
        ),
      )
      .forEach((animation) => {
        animation.currentTime = 200;
      }),
  );
  const midpoint = await content.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    opacities: [...element.querySelectorAll<HTMLElement>('[role=tabpanel]:not([hidden])')].map(
      (panel) => Number(getComputedStyle(panel).opacity),
    ),
    duplicateIds: [...element.querySelectorAll('[id]')]
      .map((child) => child.id)
      .filter((id, index, ids) => ids.indexOf(id) !== index),
  }));
  expect(midpoint.height).toBeGreaterThan(Math.min(...heights));
  expect(midpoint.height).toBeLessThan(Math.max(...heights));
  expect(midpoint.opacities).toHaveLength(2);
  expect(midpoint.opacities.every((opacity) => opacity > 0 && opacity < 1)).toBe(true);
  expect(midpoint.duplicateIds).toEqual([]);
  await expect(panel(page).locator('.settings-tabs-shell')).toBeInViewport();
  await expect(panel(page).locator('.settings-tabs-shell')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await expect(panel(page).locator('.settings-tabs-shell')).toHaveCSS('padding-bottom', '0px');
  await page.screenshot({
    path: testInfo.outputPath('settings-content-midpoint-1127.png'),
    animations: 'allow',
  });
  await content.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) =>
        ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
          '.settings-content, [role=tabpanel]',
        ),
      )
      .forEach((animation) => animation.finish()),
  );
  await expect(outgoing).not.toBeVisible();
  await expect(panel(page).locator('app-error-demo')).toHaveCount(0);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  await incoming
    .locator('app-keyboard-options')
    .getByRole('radio', { name: 'Windows', exact: true })
    .check();
  await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).press('End');
  await content.evaluate((element) => {
    for (const target of [element, ...element.querySelectorAll('[role=tabpanel]')])
      target.getAnimations().forEach((animation) => {
        animation.currentTime = 200;
      });
  });
  const interruptedHeight = await content.evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).press('Home');
  const resumedHeight = await content.evaluate((element) =>
    Number.parseFloat(
      String((element.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].height),
    ),
  );
  expect(resumedHeight).toBeCloseTo(interruptedHeight, 1);
  await expect(panel(page).getByRole('tab', { name: 'Typing', exact: true })).toBeFocused();
  await expect(incoming).not.toBeVisible();
  const typing = panel(page).locator('#settings-panel-typing');
  const backward = await typing.evaluate((element) =>
    (element.getAnimations()[0].effect as KeyframeEffect)
      .getKeyframes()
      .map((frame) => frame.transform),
  );
  expect(backward).toEqual(['translateX(-24px)', 'translateX(0px)']);
  await expect(incoming.locator('app-keyboard-options input[value=windows]')).toBeChecked();
  await expect(panel(page).getByRole('tabpanel')).toHaveCount(1);
  await expect(panel(page).locator('.retiring')).toHaveCount(1);
  await content.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) =>
        ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
          '.settings-content, [role=tabpanel]',
        ),
      )
      .forEach((animation) => animation.finish()),
  );
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect(panel(page).locator('app-metric-demo')).toHaveCount(0);
  await panel(page).getByRole('tab', { name: 'Typing', exact: true }).press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('app-settings-panel .settings-content')
        .evaluate(
          (element) =>
            element
              .getAnimations({ subtree: true })
              .filter((animation) =>
                ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                  '.settings-content, [role=tabpanel]',
                ),
              ).length,
        ),
    )
    .toBe(0);
  await page.locator('.settings-button:visible').click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('tab', { name: 'Keyboard', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect(content.locator('app-keyboard')).toHaveCount(5);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
});

test('skips content motion for reduced motion and the animation preference, and cancels midflight opt-out', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  const content = panel(page).locator('.settings-content');
  await panel(page).getByRole('tab', { name: 'Appearance', exact: true }).click();
  await panel(page).locator('#page-transitions').uncheck();
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).click();
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  await expect(panel(page).locator('.settings-tab-indicator')).toHaveCSS(
    'transition-duration',
    '0s',
  );
  await panel(page).getByRole('tab', { name: 'Appearance', exact: true }).click();
  await panel(page).locator('#page-transitions').check();
  await panel(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await expect(panel(page).locator('.retiring')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  await panel(page).getByRole('tab', { name: 'Metrics', exact: true }).click();
  await expect(panel(page).locator('.retiring')).toHaveCount(0);
  await expect
    .poll(() =>
      content.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter((animation) =>
              ((animation.effect as KeyframeEffect).target as HTMLElement).matches(
                '.settings-content, [role=tabpanel]',
              ),
            ).length,
      ),
    )
    .toBe(0);
  await expect(panel(page).locator('app-keyboard')).toHaveCount(0);
});

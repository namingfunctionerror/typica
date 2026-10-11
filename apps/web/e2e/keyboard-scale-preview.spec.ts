import { expect, test, type Page } from '@playwright/test';

const preferences = (page: Page) => page.locator('app-settings-panel > dialog[open]');
const preview = (page: Page) => page.locator('app-keyboard-preview-dialog dialog');
const topTab = (page: Page) => page.locator('app-keyboard-drawer .keyboard-handle button');

async function recordPreview(page: Page) {
  return page.evaluateHandle(() => ({
    done: new Promise<
      { phase: string; width: number; header: number; surface: number; backdrop: number }[]
    >((resolve) => {
      const samples: {
        phase: string;
        width: number;
        header: number;
        surface: number;
        backdrop: number;
      }[] = [];
      let started = 0;
      const record = (time: number) => {
        started ||= time;
        const dialog = document.querySelector<HTMLDialogElement>(
          'app-keyboard-preview-dialog dialog',
        );
        if (dialog?.open)
          samples.push({
            phase: dialog.dataset['phase'] ?? '',
            width: dialog.querySelector('.expanded-preview')!.getBoundingClientRect().width,
            header: Number(getComputedStyle(dialog.querySelector('header')!).opacity),
            surface: Number(getComputedStyle(dialog.querySelector('.dialog-surface')!).opacity),
            backdrop: Number(getComputedStyle(dialog, '::backdrop').opacity),
          });
        if (time - started < 800) requestAnimationFrame(record);
        else resolve(samples);
      };
      requestAnimationFrame(record);
    }),
  }));
}

for (const width of [1127, 646]) {
  test(`expands the keyboard before framing the modal and reverses in order at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 680 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/en/practice/');
    await page.locator('.settings-button').click();
    const expand = preferences(page).getByRole('button', { name: 'Expand: Windows', exact: true });
    await expand.scrollIntoViewIfNeeded();
    const opening = await recordPreview(page);
    await expand.click();
    await expect(preview(page)).toHaveAttribute('data-phase', 'open');
    const thumbnail = expand.locator('..').locator('.platform-preview');
    await expect(thumbnail).toHaveCSS('visibility', 'hidden');
    const samples = await opening.evaluate(({ done }) => done);
    await opening.dispose();
    const expansion = samples.filter(({ phase }) => phase === 'expanding');
    const framing = samples.filter(({ phase }) => phase === 'framing');
    expect(expansion.length).toBeGreaterThan(3);
    expect(
      Math.max(...expansion.map(({ width }) => width)) -
        Math.min(...expansion.map(({ width }) => width)),
    ).toBeGreaterThan(30);
    expect(
      expansion.every(
        ({ header, surface, backdrop }) => header === 0 && surface === 0 && backdrop === 0,
      ),
    ).toBe(true);
    expect(framing.some(({ surface }) => surface > 0 && surface < 1)).toBe(true);
    const finalWidth = (await preview(page).locator('.expanded-preview').boundingBox())!.width;
    expect(framing.every(({ width }) => Math.abs(width - finalWidth) < 1)).toBe(true);
    await expect(preview(page).locator('header button')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(preview(page).locator('header button')).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath(`framed-keyboard-${width}.png`) });
    const closing = await recordPreview(page);
    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveCount(0);
    const closed = await closing.evaluate(({ done }) => done);
    await closing.dispose();
    const unframing = closed.filter(({ phase }) => phase === 'unframing');
    const collapse = closed.filter(({ phase }) => phase === 'collapsing');
    expect(unframing.some(({ surface }) => surface > 0 && surface < 1)).toBe(true);
    expect(unframing.every(({ width }) => Math.abs(width - finalWidth) < 1)).toBe(true);
    expect(collapse.length).toBeGreaterThan(2);
    expect(
      collapse.every(
        ({ header, surface, backdrop }) => header === 0 && surface === 0 && backdrop < 0.02,
      ),
    ).toBe(true);
    await expect(preferences(page)).toBeVisible();
    await expect(expand).toBeFocused();
    await expect(thumbnail).toHaveCSS('visibility', 'visible');

    // Closing before the first phase finishes must never reveal the framing.
    await expand.click();
    await expect(preview(page)).toHaveAttribute('data-phase', 'expanding');
    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveCount(0);
    await expect(preferences(page)).toBeVisible();
    await expect(expand).toBeFocused();
  });
}

for (const width of [1127, 646, 390]) {
  test(`scales all drawer tabs with the keyboard and keeps reveal geometry at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 680 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en/practice/');
    await topTab(page).click();
    async function checkScale() {
      await expect
        .poll(async () =>
          page.locator('app-keyboard-drawer').evaluate((element) => {
            const scale =
              element.querySelector('.main-keyboard svg')!.getBoundingClientRect().width / 810;
            const dimensions = [
              ['.keyboard-handle', 76, 35, 22],
              ['.settings-handle', 35, 64, 20],
              ['.numpad-handle', 35, 64, 17],
            ] as const;
            return Math.max(
              ...dimensions.flatMap(([selector, width, height, iconWidth]) => {
                const button = element.querySelector(`${selector} button`)!;
                const box = button.getBoundingClientRect();
                return [
                  Math.abs(box.width - width * scale),
                  Math.abs(box.height - height * scale),
                  Math.abs(
                    button.querySelector('svg')!.getBoundingClientRect().width - iconWidth * scale,
                  ),
                ];
              }),
            );
          }),
        )
        .toBeLessThan(0.15);
      const content = (await page.locator('.keyboard-content').boundingBox())!;
      expect(Math.abs(content.y + content.height - 680)).toBeLessThan(1);
      const reserved = await page
        .locator('app-typing-page main')
        .evaluate((element) =>
          Number.parseFloat((element as HTMLElement).style.getPropertyValue('--keyboard-space')),
        );
      expect(Math.abs(reserved - content.height)).toBeLessThan(1);
    }
    await checkScale();
    await page.locator('.numpad-handle button').click();
    await checkScale();
    await page.screenshot({ path: testInfo.outputPath(`scaled-tabs-${width}.png`) });
    const bounds = (await topTab(page).boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + 220, {
      steps: 12,
    });
    await page.mouse.up();
    await expect(topTab(page)).toHaveAttribute('aria-expanded', 'false');
    const closedBounds = (await topTab(page).boundingBox())!;
    expect(closedBounds.y).toBeGreaterThan(630);
    expect(closedBounds.y + closedBounds.height).toBeLessThanOrEqual(681.5);
    await topTab(page).focus();
    await page.keyboard.press('ArrowUp');
    await expect(topTab(page)).toHaveAttribute('aria-expanded', 'true');
    await checkScale();
  });
}

test('uses immediate modal states with reduced motion and retains generous touch targets', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 680 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  try {
    await page.goto('/en/practice/');
    const box = (await topTab(page).boundingBox())!;
    // Touch above the small visual tab, inside its transparent 44px target.
    await page.touchscreen.tap(box.x + box.width / 2, box.y - 12);
    await expect(topTab(page)).toHaveAttribute('aria-expanded', 'true');
    for (const selector of ['.keyboard-handle', '.settings-handle', '.numpad-handle']) {
      const target = await page.locator(`${selector} button`).evaluate((button) => ({
        width: parseFloat(getComputedStyle(button, '::after').width),
        height: parseFloat(getComputedStyle(button, '::after').height),
      }));
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('.settings-button').click();
    const expand = preferences(page).getByRole('button', { name: 'Expand: Windows', exact: true });
    await expand.click();
    await expect(preview(page)).toHaveAttribute('data-phase', 'open');
    expect(
      await preview(page).evaluate((element) => element.getAnimations({ subtree: true }).length),
    ).toBe(0);
    await expect(preview(page).locator('header')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveCount(0);
    await expect(preferences(page)).toBeVisible();
    await expect(expand).toBeFocused();
  } finally {
    await context.close();
  }
});

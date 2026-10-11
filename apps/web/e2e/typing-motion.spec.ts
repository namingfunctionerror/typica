import { expect, test, type Page } from '@playwright/test';

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(page.locator('.capture')).toBeFocused();
}

for (const caretStyle of ['line', 'underline', 'block'] as const) {
  test(`${caretStyle} moves continuously and letters fade without changing typing accuracy`, async ({
    page,
  }) => {
    await page.addInitScript((caretStyle) => {
      localStorage.setItem('typica.settings', JSON.stringify({ caretStyle, showKeyboard: false }));
    }, caretStyle);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/en/practice/');
    await useText(page, 'abcdef');
    await expect(page.locator('.exercise')).toHaveCSS('font-size', '28px');
    const caret = page.locator('.typing-caret');
    await expect(caret).toHaveClass(/positioned/);
    await expect(caret).toHaveCSS('animation-duration', '1.4s');
    const pulse = await caret.evaluate((element) => {
      const animation = element
        .getAnimations()
        .find(
          (item) => item instanceof CSSAnimation && item.animationName.endsWith('cursor-pulse'),
        )!;
      animation.pause();
      const opacity = [0, 140, 350, 700, 1050, 1260, 1400].map((time) => {
        animation.currentTime = time;
        return Number(getComputedStyle(element).opacity);
      });
      animation.currentTime = 700;
      const glyphOpacity = getComputedStyle(document.querySelector('.current')!).opacity;
      animation.play();
      return { opacity, glyphOpacity };
    });
    expect(pulse.opacity[0]).toBe(1);
    expect(pulse.opacity[1]).toBeLessThan(0.99);
    expect(pulse.opacity[2]).toBeCloseTo(0.5, 2);
    expect(pulse.opacity[3]).toBe(0);
    expect(pulse.opacity[4]).toBeCloseTo(0.5, 2);
    expect(pulse.opacity[5]).toBeLessThan(0.99);
    expect(pulse.opacity[6]).toBe(1);
    expect(pulse.glyphOpacity).toBe('1');
    const shape = await caret.boundingBox();
    if (caretStyle === 'line') expect(shape!.width).toBe(2);
    else if (caretStyle === 'underline') expect(shape!.height).toBe(2);
    else {
      expect(shape!.width).toBeGreaterThan(2);
      expect(shape!.height).toBeGreaterThan(2);
    }
    // Begin sampling before input so intermediate frames cannot be missed by locator waits.
    const recording = await page.locator('.exercise').evaluateHandle((exercise) => ({
      samples: new Promise<{ x: number; color: string }[]>((resolve) => {
        const caret = exercise.querySelector('.typing-caret')!;
        const letter = exercise.querySelector('.letter')!;
        const samples: { x: number; color: string }[] = [];
        const started = performance.now();
        const sample = () => {
          samples.push({
            x: caret.getBoundingClientRect().x,
            color: getComputedStyle(letter).color,
          });
          if (performance.now() - started < 650) requestAnimationFrame(sample);
          else resolve(samples);
        };
        sample();
      }),
    }));
    await page.keyboard.insertText('a');
    const samples = await recording.evaluate(({ samples }) => samples);
    await recording.dispose();
    const first = samples[0];
    const last = samples.at(-1)!;
    expect(last.x - first.x).toBeGreaterThan(5);
    expect(samples.some((s) => s.x > first.x + 0.5 && s.x < last.x - 0.5)).toBe(true);
    expect(new Set(samples.map((s) => s.color)).size).toBeGreaterThan(2);
    await expect(page.locator('.correct')).toHaveCSS('color', 'rgb(83, 170, 128)');
    await expect(page.getByTestId('errors')).toHaveText('0');
    await expect(page.locator('.current')).toHaveText('b');

    // A correction uses the same moving caret and returns cleanly to the real cursor.
    await page.keyboard.insertText('x');
    await expect(caret).toHaveClass(/correction/);
    await expect(page.getByTestId('errors')).toHaveText('1');
    await page.keyboard.press('Backspace');
    await expect(caret).not.toHaveClass(/correction/);
    await expect(page.locator('.current')).toHaveText('b');
    await expect(page.locator('.capture')).toHaveValue('a');
  });
}

test('caret stays aligned through line breaks, scrolling, resizing, and large fonts with reduced motion', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'typica.settings',
      JSON.stringify({ fontSize: 48, caretStyle: 'line', showKeyboard: false }),
    );
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/practice/');
  const line = 'one two three four five six seven eight nine ten\n';
  await useText(page, line.repeat(8));
  await page.keyboard.insertText(line.repeat(4) + 'one two');
  await expect(page.locator('.exercise')).toHaveCSS('font-size', '48px');
  await expect(page.locator('.typing-caret')).toHaveCSS('transition-duration', '0s');
  for (const width of [1440, 780, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.locator('.exercise').evaluate((exercise) => {
          const glyph = exercise.querySelector('.current')!.getClientRects()[0];
          const caret = exercise.querySelector('.typing-caret')!.getBoundingClientRect();
          const bounds = exercise.getBoundingClientRect();
          return (
            Math.abs(caret.left + 1 - glyph.left) < 1 &&
            Math.abs(caret.top - glyph.top) < 1 &&
            caret.top >= bounds.top &&
            caret.bottom <= bounds.bottom
          );
        }),
      )
      .toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

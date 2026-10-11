import { expect, test } from '@playwright/test';

for (const scenario of [
  { width: 1440, height: 1024, language: 'en', theme: 'light' },
  { width: 390, height: 844, language: 'ru', theme: 'dark' },
] as const) {
  test(`previews every result on ${scenario.width}px ${scenario.language} ${scenario.theme}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(({ language, theme }) => {
      localStorage.setItem('typica.language', language);
      localStorage.setItem('typica.theme', theme);
    }, scenario);
    await page.goto('/__dev/results');
    await expect(page.locator('.example')).toHaveCount(8);
    await expect(page.locator('app-typing-page')).toHaveCount(0);
    await expect(
      page.locator('main').getByText(/^(?:resultsGallery|results|assessment)\.[a-zA-Z.]+$/),
    ).toHaveCount(0);
    expect(await page.locator('body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('gallery.png'), animations: 'disabled' });

    const modal = page.locator('app-results-dialog dialog');
    for (const tier of ['common', 'uncommon', 'rare', 'epic', 'legendary']) {
      const card = page.locator(`[data-example="${tier}"]`);
      await expect(card.locator('app-results-content')).toHaveAttribute('data-rarity', tier);
      await expect(card.getByTestId('result-short-sample')).toHaveCount(0);
      const score = await card.getByTestId('result-score').textContent();
      await card.locator('.open-button').click();
      await expect(modal).toBeVisible();
      await expect(modal).toHaveAttribute('data-rarity', tier);
      await expect(modal.getByTestId('result-score')).toHaveText(score!);
      expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      await page.keyboard.press('Escape');
      await expect(modal).not.toBeVisible();
    }

    const short = page.locator('[data-example="short"]');
    const unratedLabel = scenario.language === 'ru' ? 'Без оценки' : 'Not rated';
    await expect(short.getByTestId('result-difficulty')).toHaveText(unratedLabel);
    await expect(short.getByTestId('result-short-sample')).toBeVisible();
    await expect(short.getByTestId('result-interval')).toHaveText('—');
    for (const example of ['short', 'custom', 'unrated']) {
      const card = page.locator(`[data-example="${example}"]`);
      await expect(card.locator('app-results-content')).toHaveAttribute('data-rarity', 'common');
      await expect(card.locator('.example-screen')).toHaveCSS(
        '--result-accent',
        await card.evaluate((element) =>
          getComputedStyle(element).getPropertyValue('--rarity-common').trim(),
        ),
      );
      await expect(card.locator('.score-goal')).toHaveCount(0);
      await card.locator('.open-button').click();
      await expect(modal).toHaveAttribute('data-rarity', 'common');
      await expect(modal.locator('.score-goal')).toHaveCount(0);
      await page.keyboard.press('Escape');
    }
    const custom = page.locator('[data-example="custom"]');
    await expect(custom.getByTestId('result-score')).toHaveText('730');
    await expect(custom.getByTestId('result-characters')).toHaveText('1200');
    await expect(
      page.locator('[data-example="unrated"]').getByTestId('result-difficulty'),
    ).toHaveText(unratedLabel);
    await short.locator('.open-button').click();
    await modal.locator('.actions .primary').click();
    await expect(modal).not.toBeVisible();
    await expect(page).toHaveURL(/\/__dev\/results$/);
    await expect(page.locator('.example')).toHaveCount(8);

    const duplicateIds = await page.locator('[id]').evaluateAll((elements) => {
      const ids = elements.map((el) => el.id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    });
    expect(duplicateIds).toEqual([]);
  });
}

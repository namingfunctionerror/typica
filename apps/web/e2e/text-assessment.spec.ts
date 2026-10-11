import { expect, test, type Page } from '@playwright/test';

async function choose(page: Page, id: string, label: string): Promise<void> {
  await page.locator('#' + id).click();
  await page
    .locator('#' + id + '-options')
    .getByRole('option', { name: label, exact: true })
    .click();
  await expect(page.locator('#' + id)).toHaveText(label);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    Math.random = () => 0;
  });
  await page.goto('/en/practice/');
});

test('evaluates pasted text from 300 graphemes without applying it, and clears stale reports', async ({
  page,
}) => {
  const original = await page.locator('.exercise').textContent();
  await page.locator('.text-settings-button').click();
  const draft = page.locator('#custom-text');
  const evaluate = page.getByRole('button', { name: 'Evaluate', exact: true });
  await draft.fill('ab'.repeat(149) + '👩🏽‍💻');
  await expect(evaluate).toBeDisabled();
  await expect(page.locator('#text-limit')).toContainText('299');
  await draft.fill('ab '.repeat(100));
  await expect(evaluate).toBeEnabled();
  await evaluate.click();
  await expect(page.locator('.assessment-report')).toContainText('300 chars');
  await expect(page.locator('.assessment-report')).toContainText('Short');
  await expect(page.locator('.assessment-report')).toContainText('/ 100');
  await expect(page.locator('.exercise')).toHaveText(original!);
  await draft.fill('ab '.repeat(100) + '🙂');
  await expect(page.locator('.assessment-report')).toHaveCount(0);
  await evaluate.click();
  await expect(page.locator('.assessment-report')).toContainText('Not rated');
  await expect(page.locator('.assessment-report')).not.toContainText('/ 100');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.text-settings-button').click();
  await expect(page.locator('.assessment-report')).toHaveCount(0);
  await expect(page.locator('.exercise')).toHaveText(original!);
});

test('sorts catalog lengths in both directions and filters by difficulty', async ({ page }) => {
  await page.locator('.text-settings-button').click();
  const options = page.locator('#practice-text-options [role="option"]');
  const originalLabels = await options.allTextContents();
  expect(originalLabels).toHaveLength(50);
  const difficultyOptions = page.locator('#practice-difficulty-options [role="option"]');
  const difficultyLabels = (await difficultyOptions.allTextContents()).map((label) => label.trim());
  expect(difficultyLabels[0]).toBe('All difficulties');
  expect(new Set(difficultyLabels.slice(1))).toEqual(
    new Set(originalLabels.map((label) => label.trim().split(' · ').at(-1))),
  );
  const selectedId = await page.locator('#practice-text').getAttribute('value');
  await choose(page, 'practice-sort', 'Shortest first');
  const ascending = (await options.allTextContents()).map((label) =>
    Number(label.match(/ · (\d+) chars · /)![1]),
  );
  expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
  expect(ascending[0]).toBeLessThan(300);
  expect((await options.first().textContent())!).not.toContain('Too short');
  await choose(page, 'practice-sort', 'Longest first');
  const descending = (await options.allTextContents()).map((label) =>
    Number(label.match(/ · (\d+) chars · /)![1]),
  );
  expect(descending).toEqual([...ascending].reverse());
  await expect(page.locator('#practice-text')).toHaveAttribute('value', selectedId!);
  await choose(page, 'practice-sort', 'Catalog order');
  await expect(options).toHaveText(originalLabels);
  const difficulty = originalLabels[0].trim().split(' · ').at(-1)!;
  await choose(page, 'practice-difficulty', difficulty);
  expect((await difficultyOptions.allTextContents()).map((label) => label.trim())).toEqual(
    difficultyLabels,
  );
  expect(await options.count()).toBeGreaterThan(0);
  expect(await options.count()).toBeLessThan(50);
  for (const label of await options.allTextContents()) {
    expect(label.trim().endsWith(' · ' + difficulty)).toBe(true);
  }
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeEnabled();
});

test('handles empty length filters and keeps the assessment controls usable on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.text-settings-button').click();
  await choose(page, 'practice-length', 'Extended · 1200+');
  await expect(page.locator('.catalog-empty')).toBeVisible();
  await expect(page.locator('#practice-text')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeDisabled();
  await expect(page.locator('#practice-difficulty-options [role="option"]')).toHaveText([
    'All difficulties',
  ]);
  await choose(page, 'practice-length', 'All lengths');
  await expect(page.locator('#practice-text')).toBeEnabled();
  await page.locator('#custom-text').fill('ab '.repeat(100));
  await page.getByRole('button', { name: 'Evaluate', exact: true }).click();
  await expect(page.locator('.assessment-report')).toBeVisible();
  expect(
    await page
      .locator('dialog[open]')
      .evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0);
  expect(await page.locator('dialog[open]').innerText()).not.toMatch(
    /assessment\.|catalog\.|editor\./,
  );
});

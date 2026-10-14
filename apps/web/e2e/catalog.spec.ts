import { expect, test, type Page } from '@playwright/test';

async function choose(page: Page, id: string, label: string): Promise<void> {
  await page.locator('#' + id).click();
  await page
    .locator('#' + id + '-options')
    .getByRole('option', { name: label, exact: true })
    .click();
}

async function openLibrary(page: Page): Promise<void> {
  await page.locator('.text-settings-button').click();
  await expect(page.locator('app-custom-text-dialog dialog')).toBeVisible();
  await page.locator('#library-tab').click();
  await expect(page.locator('.text-card').first()).toBeVisible();
}

async function openAdvanced(page: Page): Promise<void> {
  const details = page.locator('.advanced-filters');
  if (!(await details.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await details.locator('summary').click();
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'ru');
    Math.random = () => 0;
  });
  await page.goto('/ru/practice/');
});

for (const width of [1440, 390]) {
  test.describe(`text library at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    });

    test('previews and filters the catalog, keeps the active exercise until applying', async ({
      page,
    }) => {
      const original = await page.locator('.exercise').textContent();
      const started = performance.now();
      await openLibrary(page);
      const count = await page.locator('.text-card').count();
      expect(count).toBe(50);
      const openedMs = Math.round(performance.now() - started);
      await test.info().attach('catalog-opening', {
        body: JSON.stringify({ width, count, openedMs }),
        contentType: 'application/json',
      });
      expect((await page.locator('.text-preview').first().innerText()).length).toBeGreaterThan(20);
      await expect(page.locator('.catalog-author').first()).not.toHaveText('');
      await expect(page.locator('.advanced-filters')).not.toHaveAttribute('open', '');
      await openAdvanced(page);
      await expect(page.locator('#practice-category')).toHaveText('Все категории');
      await choose(page, 'practice-tag', 'Природа');
      const choices = page.locator('.text-card');
      expect(await choices.count()).toBeGreaterThan(1);
      expect(await choices.count()).toBeLessThan(count);
      const selected = choices.last().locator('input');
      const selectedId = await selected.getAttribute('value');
      const selectedPreview = await choices.last().locator('.text-preview').textContent();
      await selected.check();
      await expect(selected).toBeChecked();
      await expect(page.locator('.exercise')).toHaveText(original!);
      await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
      await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
      await expect(page.locator('.exercise')).toHaveText(selectedPreview!);
      await expect(page.locator('.source')).toHaveAttribute('href', /^https:\/\//);
      await openLibrary(page);
      await expect(page.locator('#practice-tag')).toHaveText('Природа');
      await expect(page.locator('.text-card.selected input')).toHaveValue(selectedId!);
      await expect(page.locator('dialog[open]')).toBeVisible();
      expect(
        await page
          .locator('dialog[open]')
          .evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0);
    });

    test('saves search across cancellation and reload and resets it', async ({ page }) => {
      await openLibrary(page);
      const total = await page.locator('.text-card').count();
      const phrase = (await page.locator('.text-preview').last().textContent())!
        .trim()
        .slice(0, 80);
      await page.locator('#practice-search').fill(phrase);
      expect(await page.locator('.text-card').count()).toBeGreaterThan(0);
      expect(await page.locator('.text-card').count()).toBeLessThan(total);
      await page.getByRole('button', { name: 'Отмена', exact: true }).click();
      await openLibrary(page);
      await expect(page.locator('#practice-search')).toHaveValue(phrase);
      await page.getByRole('button', { name: 'Отмена', exact: true }).click();
      await page.reload();
      await openLibrary(page);
      await expect(page.locator('#practice-search')).toHaveValue(phrase);
      await page.locator('#practice-search').fill('zzmissingtextzz');
      await expect(page.locator('.catalog-empty')).toBeVisible();
      await expect(page.locator('.apply')).toBeDisabled();
      await expect(page.locator('.random-result')).toBeDisabled();
      await page.locator('.reset-filters').click();
      await expect(page.locator('#practice-search')).toHaveValue('');
      await expect(page.locator('.text-card')).toHaveCount(total);
      await expect(page.locator('.reset-filters')).toBeDisabled();
    });

    test('separates custom text from the library and keeps its draft when switching tabs', async ({
      page,
    }) => {
      await openLibrary(page);
      await page.locator('#library-tab').press('ArrowRight');
      await expect(page.locator('#custom-tab')).toBeFocused();
      await expect(page.locator('#library-panel')).not.toBeVisible();
      await expect(page.locator('#custom-panel')).toBeVisible();
      await page.locator('#custom-text').fill('Мой короткий текст.');
      await page.locator('#library-tab').click();
      await expect(page.locator('#custom-panel')).not.toBeVisible();
      await page.locator('.text-card').last().locator('input').check();
      await page.locator('#custom-tab').click();
      await expect(page.locator('#custom-text')).toHaveValue('Мой короткий текст.');
      await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
      await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
      await expect(page.locator('.exercise')).toHaveText('Мой короткий текст.');
      await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toBeFocused();
    });

    test('keeps advanced select menus within the viewport and accepts keyboard selection', async ({
      page,
    }) => {
      await openLibrary(page);
      await openAdvanced(page);
      const category = page.locator('#practice-category');
      await category.focus();
      await category.press('End');
      await category.press('Enter');
      await expect(category).toHaveText('Классика');
      await page.locator('#practice-tag').click();
      const tagMenu = page.locator('#practice-tag-options');
      await expect(tagMenu).toBeVisible();
      const box = await tagMenu.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(width === 390 ? 844 : 960);
      await page.locator('#practice-tag').press('End');
      await page.locator('#practice-tag').press('Enter');
      await expect(tagMenu).not.toBeVisible();
      await expect(page.locator('#practice-tag')).not.toHaveText('Все теги');
      await expect(page.locator('.active-filters')).not.toHaveText('');
      await expect(page.locator('.text-card.selected')).toBeVisible();
      expect(
        await page
          .locator('dialog[open]')
          .evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0);
    });
  });
}

test('keeps the interface language while choosing a catalog in another text language', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(page.locator('.text-preview').first()).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await page.locator('.language-button').click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await openLibrary(page);
  await expect(page.locator('.text-card')).toHaveCount(50);
  expect(
    await page
      .locator('.text-preview')
      .evaluateAll((previews) =>
        previews.every((preview) => preview.getAttribute('lang') === 'en'),
      ),
  ).toBe(true);
  await openAdvanced(page);
  await expect(page.locator('#practice-category')).toHaveText('Все категории');
});

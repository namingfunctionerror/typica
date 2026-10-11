import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ locale: 'en-US' });

const previewCard = (page: Page, tier: string) => page.locator(`[data-example="${tier}"]`);
const content = (card: Locator) => card.locator('app-results-content');
const finalScore = async (card: Locator) =>
  Number(await card.getByTestId('result-score').getAttribute('aria-label'));

async function freezeClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-10-09T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-09T12:00:01Z'));
}

async function completeSample(page: Page): Promise<void> {
  await page.locator('.text-settings-button').click();
  await page.locator('#custom-text').fill('abcdef');
  await page.locator('app-custom-text-dialog .apply').click();
  await freezeClock(page);
  await page.keyboard.insertText('a');
  await page.clock.runFor(1000);
  await page.keyboard.insertText('bcdef');
  await page.clock.runFor(32);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('reveals a completed score once and reopens the same result immediately', async ({ page }) => {
  await page.goto('/en/practice/');
  await completeSample(page);
  const dialog = page.locator('app-results-dialog dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-rarity', 'common');
  await expect(content(dialog)).toHaveAttribute('data-revealing', 'true');
  await expect(dialog.getByTestId('result-score')).toHaveAttribute('aria-label', '360');
  expect(Number(await dialog.getByTestId('result-score').textContent())).toBeLessThan(360);
  await expect(dialog.locator('.result-particles')).toHaveCount(0);
  await expect(dialog.locator('.score-goal')).toHaveCount(0);

  await page.clock.runFor(1600);
  await expect(dialog.getByTestId('result-score')).toHaveText('360');
  await expect(content(dialog)).toHaveAttribute('data-revealing', 'false');
  await expect(dialog.locator('.result-particles')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Complete. View results', exact: true }).click();
  await page.clock.runFor(16);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('result-score')).toHaveText('360');
  await expect(content(dialog)).toHaveAttribute('data-revealing', 'false');
  await expect(dialog.locator('.result-particles')).toHaveCount(0);
});

test('gallery reveals each card on arrival, supports replay, and cleans up its particles', async ({
  page,
}) => {
  await page.goto('/__dev/results');
  const rare = previewCard(page, 'rare');
  await expect(content(rare)).toHaveAttribute('data-revealing', 'false');
  await rare.locator('.result-hero').scrollIntoViewIfNeeded();
  await expect(content(rare)).toHaveAttribute('data-revealing', 'true');
  await expect(rare.locator('.result-particles')).toHaveCount(1);
  const sheen = () =>
    rare.locator('.result-hero').evaluate((element) => ({
      transform: getComputedStyle(element, '::before').transform,
      opacity: Number(getComputedStyle(element, '::before').opacity),
    }));
  const initialSheen = await sheen();
  await expect.poll(async () => (await sheen()).transform).not.toBe(initialSheen.transform);
  await expect.poll(async () => (await sheen()).opacity).toBeGreaterThan(0);
  await expect(content(rare)).toHaveAttribute('data-revealing', 'false');
  const score = await finalScore(rare);
  await expect(rare.getByTestId('result-score')).toHaveText(String(score));
  await expect(rare.locator('.result-particles')).toHaveCount(0);

  await page.locator('main > header').scrollIntoViewIfNeeded();
  await rare.locator('.result-hero').scrollIntoViewIfNeeded();
  await expect(content(rare)).toHaveAttribute('data-revealing', 'false');
  await freezeClock(page);
  await rare.locator('.replay-button').click();
  await page.clock.runFor(32);
  await expect(content(rare)).toHaveAttribute('data-revealing', 'true');
  expect(Number(await rare.getByTestId('result-score').textContent())).toBeLessThan(score);
  await expect(rare.locator('.result-particles')).toHaveCount(1);
  const revealSample = async () => ({
    score: Number(await rare.getByTestId('result-score').textContent()),
    fill: await rare
      .locator('.goal-track > span')
      .evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a),
  });
  await page.clock.runFor(200);
  const earlyStart = await revealSample();
  await page.clock.runFor(200);
  const earlyEnd = await revealSample();
  await page.clock.runFor(320);
  const lateStart = await revealSample();
  // Both numbers and the bar keep moving past the previous 720ms finish.
  expect(lateStart.score).toBeLessThan(score);
  await page.clock.runFor(200);
  const lateEnd = await revealSample();
  expect(lateEnd.score).toBeGreaterThan(lateStart.score);
  expect(lateEnd.score - lateStart.score).toBeLessThan(earlyEnd.score - earlyStart.score);
  expect(lateEnd.fill).toBeGreaterThan(lateStart.fill);
  expect(lateEnd.fill - lateStart.fill).toBeLessThan((earlyEnd.fill - earlyStart.fill) / 2);
  await expect(rare.getByTestId('result-score')).toHaveAttribute('aria-label', String(score));
  await page.clock.runFor(680);
  await expect(rare.getByTestId('result-score')).toHaveText(String(score));
  await expect(content(rare)).toHaveAttribute('data-revealing', 'false');
  await expect(rare.locator('.result-particles')).toHaveCount(0);
});

test('higher tiers show one, three, and five particle bursts before cleaning up', async ({
  page,
}) => {
  await page.goto('/__dev/results');
  await freezeClock(page);
  for (const tier of ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const) {
    const card = previewCard(page, tier);
    await card.locator('.replay-button').click();
    await page.clock.runFor(32);
    await expect(content(card)).toHaveAttribute('data-revealing', 'true');
    await expect(card.locator('.result-particles')).toHaveCount(
      ['rare', 'epic', 'legendary'].includes(tier) ? 1 : 0,
    );
    await expect(card.locator('.result-burst')).toHaveCount(
      { common: 0, uncommon: 0, rare: 1, epic: 3, legendary: 5 }[tier]!,
    );
    await page.clock.runFor(1600);
    await expect(card.locator('.result-particles')).toHaveCount(0);
  }
});

test('short and custom gallery results keep a neutral card without particles or goals', async ({
  page,
}, testInfo) => {
  await page.goto('/__dev/results');
  await freezeClock(page);
  for (const example of ['short', 'custom', 'unrated']) {
    const card = previewCard(page, example);
    await card.locator('.replay-button').click();
    await page.clock.runFor(32);
    await expect(content(card)).toHaveAttribute('data-rarity', 'common');
    await expect(card.locator('.example-screen')).toHaveCSS(
      '--result-accent',
      await card.evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--rarity-common').trim(),
      ),
    );
    await expect(card.locator('.result-particles')).toHaveCount(0);
    await expect(card.locator('.score-goal')).toHaveCount(0);
    await page.clock.runFor(1600);
    if (example === 'custom') {
      await expect(card.getByTestId('result-score')).toHaveText('730');
      await expect(card.getByTestId('result-characters')).toHaveText('1200');
      await expect(card.locator('[data-award="flawless"]')).toBeVisible();
      await card.locator('.open-button').click();
      await page.clock.runFor(1600);
      const dialog = page.locator('app-results-dialog dialog');
      await expect(dialog).toHaveAttribute('data-rarity', 'common');
      await expect(dialog.getByTestId('result-score')).toHaveText('730');
      await expect(dialog.locator('.result-particles, .score-goal')).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath('custom-high-score-neutral.png'),
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
    }
  }
});

test('a completed catalog passage keeps its earned result color and score goal', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
    Math.random = () => 0;
  });
  await page.goto('/en/practice/');
  const passage = (await page.locator('app-typing-text .sr-only span[lang]').textContent())!;
  expect(passage.length).toBeGreaterThanOrEqual(300);
  const chunkSize = 20;
  const interval = Math.ceil(61_000 / (Math.ceil(passage.length / chunkSize) - 1));
  await page.locator('.capture').focus();
  await freezeClock(page);
  for (let index = 0; index < passage.length; index += chunkSize) {
    if (index) await page.clock.runFor(interval);
    await page.keyboard.insertText(passage.slice(index, index + chunkSize));
  }
  await page.clock.runFor(32);
  const dialog = page.locator('app-results-dialog dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-rarity', /^(rare|epic|legendary)$/);
  await expect(dialog.getByTestId('result-errors')).toHaveText('0');
  await expect(dialog.getByTestId('result-short-sample')).toHaveCount(0);
  await expect(dialog.locator('.score-goal')).toBeVisible();
  expect(Number(await dialog.getByTestId('result-score').textContent())).toBeGreaterThanOrEqual(
    250,
  );
});

test('pointer shadow follows the pointer and resets when leaving or closing the card', async ({
  page,
}) => {
  await page.goto('/__dev/results');
  const card = previewCard(page, 'common');
  const surface = card.locator('.example-screen');
  await surface.scrollIntoViewIfNeeded();
  const bounds = (await surface.boundingBox())!;
  const motion = () =>
    surface.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        shadowX: parseFloat(style.getPropertyValue('--result-shadow-x')),
        shadowY: parseFloat(style.getPropertyValue('--result-shadow-y')),
        rotateX: parseFloat(style.getPropertyValue('--result-rotate-x')),
        rotateY: parseFloat(style.getPropertyValue('--result-rotate-y')),
        transform: style.transform,
      };
    });
  // Wait for the scroll action to settle before entering: its trailing scroll event resets tilt.
  await surface.hover({ position: { x: bounds.width * 0.2, y: bounds.height * 0.2 } });
  await expect(surface).toHaveClass(/result-surface-active/);
  await expect.poll(async () => (await motion()).shadowX).toBeGreaterThan(0);
  await expect.poll(async () => (await motion()).shadowY).toBeGreaterThan(0);
  await expect.poll(async () => (await motion()).rotateX).toBeGreaterThan(0);
  await expect.poll(async () => (await motion()).rotateY).toBeLessThan(0);
  await expect.poll(async () => (await motion()).transform).toMatch(/^matrix3d/);
  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.8);
  await expect.poll(async () => (await motion()).shadowX).toBeLessThan(0);
  await expect.poll(async () => (await motion()).shadowY).toBeLessThan(0);
  await expect.poll(async () => (await motion()).rotateX).toBeLessThan(0);
  await expect.poll(async () => (await motion()).rotateY).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  await expect(surface).not.toHaveClass(/result-surface-active/);

  await card.locator('.open-button').click();
  const dialog = page.locator('app-results-dialog dialog');
  await dialog.locator('.result-hero').hover();
  await expect(dialog).toHaveClass(/result-surface-active/);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(dialog).not.toHaveClass(/result-surface-active/);
});

for (const scenario of [
  { width: 1440, height: 1024, language: 'en', theme: 'light' },
  { width: 390, height: 844, language: 'ru', theme: 'dark' },
] as const) {
  test(`goals and awards fit ${scenario.width}px ${scenario.language} ${scenario.theme} without rarity names`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(({ language, theme }) => {
      if (!localStorage.getItem('typica.language'))
        localStorage.setItem('typica.language', language);
      localStorage.setItem('typica.theme', theme);
    }, scenario);
    await page.goto('/__dev/results');
    await expect(page.getByTestId('result-rarity')).toHaveCount(0);
    await expect(
      page.getByText(/^(Common|Uncommon|Rare|Обычный|Необычный|Редкий|Эпический|Легендарный)$/),
    ).toHaveCount(0);
    const headings =
      scenario.language === 'ru'
        ? ['Так держать!', 'Отлично получается!', 'Красота!', 'Эпично!', 'Легендарно']
        : ['Keep it up!', "You're doing great!", 'Great job!', 'Epic!', 'Legendary'];
    for (const [index, tier] of ['common', 'uncommon', 'rare', 'epic', 'legendary'].entries()) {
      await expect(content(previewCard(page, tier)).getByRole('heading', { level: 2 })).toHaveText(
        headings[index],
      );
    }
    await expect(
      page.getByText(scenario.language === 'ru' ? 'Длина текста' : 'Text length', { exact: true }),
    ).toHaveCount(0);
    await expect(previewCard(page, 'short').locator('.score-goal')).toHaveCount(0);
    await expect(
      page.locator('main').getByText(/^(?:results|resultsGallery|assessment)\.[a-zA-Z.]+$/),
    ).toHaveCount(0);

    const rare = previewCard(page, 'rare');
    const goal = rare.locator('.score-goal [role="progressbar"]');
    await expect(goal).toHaveCount(1);
    await expect(goal).toHaveAccessibleName(/\S/);
    const [min, value, max] = await goal.evaluate((element) =>
      ['aria-valuemin', 'aria-valuenow', 'aria-valuemax'].map((name) =>
        Number(element.getAttribute(name)),
      ),
    );
    expect(value).toBeGreaterThanOrEqual(min);
    expect(value).toBeLessThanOrEqual(max);
    expect(max).toBeGreaterThan(min);

    const legendary = previewCard(page, 'legendary');
    await legendary.scrollIntoViewIfNeeded();
    await expect(legendary.locator('.goal-copy')).toHaveText(
      scenario.language === 'ru' ? 'Максимальный уровень достигнут' : 'Highest level reached',
    );
    const completedGoal = legendary.locator('.score-goal [role="progressbar"]');
    await expect(completedGoal).toHaveAttribute('aria-valuemin', '400');
    await expect(completedGoal).toHaveAttribute('aria-valuemax', '600');
    await expect(completedGoal).toHaveAttribute('aria-valuenow', '600');
    await expect(legendary.locator('.result-awards [data-award]').first()).toBeVisible();
    await expect(legendary.locator('.result-awards')).not.toBeEmpty();
    if (scenario.language === 'ru') {
      await expect(legendary.locator('[data-award="flawless"] span')).toHaveText(
        'Ни одной, представляете?',
      );
      await expect(legendary.locator('[data-award="distance"]')).toContainText(
        'Больше 1000 символов.',
      );
    }
    for (const card of await page.locator('.example-screen').all()) {
      expect(await card.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    }
    expect(
      await page.locator('body').evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBe(0);
    await page.screenshot({
      path: testInfo.outputPath('result-awards.png'),
      animations: 'disabled',
    });
    await legendary.locator('.open-button').click();
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`legendary-${scenario.language}-${scenario.theme}.png`),
      animations: 'disabled',
    });
    if (scenario.language === 'en') {
      await page.evaluate(() => localStorage.setItem('typica.language', 'ru'));
      await page.reload();
      await previewCard(page, 'legendary').locator('.open-button').click();
      await expect(page.locator('app-results-dialog dialog')).toHaveAccessibleName('Легендарно');
      await page.screenshot({
        path: testInfo.outputPath('legendary-ru-desktop.png'),
        animations: 'disabled',
      });
    }
  });
}

for (const award of [
  { errors: 5, id: 'precision2', title: 'Верная рука', percentage: 2 },
  { errors: 8, id: 'precision3', title: 'Аккуратный набор', percentage: 3 },
] as const) {
  test(`awards a completed practice with up to ${award.percentage}% errors`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('typica.language', 'ru');
      localStorage.setItem('typica.textLanguage', 'en');
      localStorage.setItem('typica.settings', JSON.stringify({ stopOnError: false }));
    });
    await page.goto('/ru/practice/');
    await page.locator('.text-settings-button').click();
    await page.locator('#custom-text').fill('a'.repeat(300));
    await page.locator('app-custom-text-dialog .apply').click();
    await freezeClock(page);
    const input = 'a' + 'b'.repeat(award.errors) + 'a'.repeat(299 - award.errors);
    // More than one minute of continuous accepted input makes this a representative sample.
    for (let index = 0; index < input.length; index += 10) {
      if (index) await page.clock.runFor(2100);
      await page.keyboard.insertText(input.slice(index, index + 10));
    }
    await page.clock.runFor(32);
    const dialog = page.locator('app-results-dialog dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('result-errors')).toHaveText(String(award.errors));
    await expect(dialog.getByTestId('result-characters')).toHaveText('300');
    await expect(dialog.getByTestId('result-short-sample')).toHaveCount(0);
    await expect(dialog).toHaveAttribute('data-rarity', 'common');
    await expect(dialog.locator('.score-goal')).toHaveCount(0);
    const highlight = dialog.locator(`[data-award="${award.id}"]`);
    await expect(highlight.locator('strong')).toHaveText(award.title);
    await expect(highlight).toContainText(`Не больше ${award.percentage}% ошибок.`);
    await expect(dialog.locator('.result-award')).toHaveCount(1);
  });
}

test('reduced motion displays final scores without bursts, reveal, or pointer effects', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__dev/results');
  const card = previewCard(page, 'legendary');
  await card.locator('.replay-button').click();
  await expect(content(card)).toHaveAttribute('data-revealing', 'false');
  await expect(card.getByTestId('result-score')).toHaveText(String(await finalScore(card)));
  await expect(card.locator('.result-particles')).toHaveCount(0);
  await card.locator('.result-hero').hover();
  await expect(card.locator('.example-screen')).not.toHaveClass(/result-surface-active/);
  expect(await card.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
  await card.locator('.open-button').click();
  const dialog = page.locator('app-results-dialog dialog');
  await expect(dialog).toBeVisible();
  await expect(content(dialog)).toHaveAttribute('data-revealing', 'false');
  await expect(dialog.getByTestId('result-score')).toHaveText(String(await finalScore(card)));
  await expect(dialog.locator('.result-particles')).toHaveCount(0);
});

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { cards, openHub } from './table.js';

const stock = {
  manufacturer: [1, 2, 1, 1, 2, 1, 1, 2],
  brewery: [2, 2, 2, 1],
  cotton: [3, 2, 3, 3],
  pottery: [1, 1, 1, 1, 1],
  iron: [1, 1, 1, 1],
  coal: [1, 2, 2, 2],
};

test('inspect the full physical mat, switch players and develop directly from the stacks', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  await page.getByTestId('hotseat-seed').fill('canal-6');
  await page.getByTestId('hotseat-name-0').fill('Ada');
  await page.getByTestId('hotseat-name-1').fill('James');
  await page.getByTestId('hotseat-curtain-toggle').uncheck();
  await page.getByTestId('btn-start-hotseat').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'hotseat');

  const mat = page.getByTestId('physical-mat-modal');
  const dedicated = page.getByTestId('btn-open-mat-modal');
  const hasDedicatedButton = await dedicated.count() > 0;
  const opener = hasDedicatedButton ? dedicated : page.getByTestId('btn-open-mat');
  await opener.click();
  // The pre-integration table has only the drawer. A failed modal launcher must still fail the test.
  test.skip(!hasDedicatedButton && await page.getByTestId('player-mat-panel').isVisible() && !await mat.count(),
    'The full-size mat has not been wired into PlayPage yet.');
  await expect(mat).toBeVisible();
  const ada = mat.getByTestId('fullmat-tab-p1');
  const james = mat.getByTestId('fullmat-tab-p2');
  const cotton = mat.getByTestId('fullmat-cotton-1');
  const factory = mat.getByTestId('fullmat-manufacturer-1');
  await expect(ada).toHaveAttribute('aria-selected', 'true');
  await expect(ada).toContainText('£17');
  await expect(mat.getByTestId(/^fullmat-zone-/)).toHaveCount(6);
  await expect(mat.locator('[data-left]')).toHaveCount(29);
  for (const [industry, counts] of Object.entries(stock)) {
    const zone = mat.getByTestId(`fullmat-zone-${industry}`);
    const positions = await zone.locator('[data-left]').evaluateAll((slots) => slots.map((slot) => {
      const { x, y } = slot.getBoundingClientRect();
      return { x, y };
    }));
    for (const [i, count] of counts.entries()) {
      const level = zone.getByTestId(`fullmat-${industry}-${i + 1}`);
      await expect(level).toHaveAttribute('data-left', String(count));
      await expect(level).toBeInViewport({ ratio: 0.99 });
      if (i === 0) continue;
      const before = positions[i - 1]!;
      const here = positions[i]!;
      if (industry === 'manufacturer' || industry === 'coal' || (industry === 'pottery' && i === 4)) {
        expect(here.y).toBeCloseTo(before.y);
        expect(here.x).toBeGreaterThan(before.x);
      } else {
        expect(here.x).toBeCloseTo(before.x);
        expect(here.y).toBeLessThan(before.y);
      }
    }
  }
  await expect(cotton).toBeDisabled();
  await expect(mat.locator('img[src^="/assets/portraits/"]')).toHaveCount(2);
  await expect(mat.locator('img[src^="/assets/industries/"]')).toHaveCount(21);
  await mat.evaluate((el) => Promise.all(Array.from(el.querySelectorAll('img'), (image) => image.decode())));
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(new URL('../../test-results/visual-audit/09-physical-mat-overlay.png', import.meta.url)),
    animations: 'disabled', scale: 'css',
  });

  await james.click();
  await expect(james).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(mat).toBeHidden();

  await page.getByTestId('action-develop').click();
  await cards(page).first().click();
  await opener.click();
  await expect(ada).toHaveAttribute('aria-selected', 'true');
  await expect(mat.getByTestId('fullmat-develop')).toBeVisible();
  await expect(mat.getByTestId('fullmat-pottery-1')).toBeDisabled();
  await expect(mat.getByTestId('fullmat-cotton-2')).toBeDisabled();
  await cotton.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'true');
  await james.click();
  await expect(cotton).toBeDisabled();
  await expect(mat.getByTestId('fullmat-develop')).toBeHidden();
  await ada.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'true');
  await cotton.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'false');
  await factory.click();
  await mat.getByTestId('fullmat-develop-repeat').click();
  await expect(mat.getByTestId('fullmat-develop')).toContainText('2/2');
  await expect(cotton).toBeDisabled();
  await factory.click();
  await expect(mat.getByTestId('fullmat-develop')).toContainText('1/2');
  await mat.getByTestId('btn-close-mat-modal').click();
  await expect(mat).toBeHidden();

  await expect(page.getByTestId('develop-manufacturer')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('table-turn')).toContainText('James');
  await page.getByTestId('nav-lang-toggle').click();
  await page.getByTestId('nav-theme-toggle').click();
  await opener.click();
  await expect(james).toHaveAttribute('aria-selected', 'true');
  await expect(factory).toHaveAttribute('data-left', '1');
  await ada.click();
  await expect(factory).toHaveAttribute('data-left', '0');
  await expect(factory.locator('img')).toHaveCount(0);
  await expect(mat.getByTestId('fullmat-manufacturer-2')).toHaveAccessibleName(/Next tile to build/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mat.getByTestId('fullmat-zone-coal')).toBeVisible();
  expect(await mat.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.mouse.click(2, 2);
  await expect(mat).toBeHidden();
  expect(errors).toEqual([]);
});

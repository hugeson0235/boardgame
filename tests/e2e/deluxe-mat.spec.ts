import { expect, test } from '@playwright/test';
import { cards, expectPainted, openHub, saveAuditShot, startHotseat, switchTableThemeAndLanguage } from './table.js';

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
  await startHotseat(page);

  const mat = page.getByTestId('physical-mat-modal');
  const opener = page.getByTestId('btn-open-mat');
  await opener.click();
  await expect(mat).toBeVisible();
  const ada = mat.getByTestId('fullmat-tab-p1');
  const james = mat.getByTestId('fullmat-tab-p2');
  const cotton = mat.getByTestId('fullmat-cotton-1');
  const factory = mat.getByTestId('fullmat-manufacturer-1');
  await expect(ada).toHaveAttribute('aria-selected', 'true');
  await expect(ada).toContainText('17');
  // Nothing but the tiles and what is printed beside them: no headings, no key, no currency sign.
  await expect(mat.getByRole('heading')).toHaveText(['개인 보드']);
  await expect(mat.locator('.steam-key')).toHaveCount(0);
  await expect(mat.getByText('£')).toHaveCount(0);
  await expect(mat.getByTestId('fullmat-zone-cotton')).toHaveAccessibleName('방직소');
  await expect(mat.getByTestId('fullmat-develop')).toHaveCount(0);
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
      if ((industry === 'manufacturer' && i > 2) || industry === 'coal' || (industry === 'pottery' && i === 4)) {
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
  await expect(mat.locator('img[src^="/assets/industries/"]')).toHaveCount(25);
  await expectPainted(mat.getByTestId('mat-bg-image'), 1);
  await mat.evaluate((el) => Promise.all(Array.from(el.querySelectorAll('img'), (image) => image.decode())));
  await page.mouse.move(0, 0);
  await saveAuditShot(page, '09-physical-mat-overlay');

  await james.click();
  await expect(james).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(mat).toBeHidden();

  await page.getByTestId('action-develop').click();
  await expect(page.getByTestId('action-step')).toHaveText('타일 개발 선택');
  // The mat opens by itself once the card is chosen.
  await cards(page).first().click();
  await expect(mat).toBeVisible();
  await expect(ada).toHaveAttribute('aria-selected', 'true');
  const confirm = mat.getByTestId('action-confirm');
  await expect(mat.getByTestId('fullmat-develop')).toBeVisible();
  await expect(page.getByTestId('action-confirm')).toHaveCount(1);
  await expect(confirm).toBeDisabled();
  await expect(mat.getByTestId('fullmat-pottery-1')).toBeDisabled();
  await expect(mat.getByTestId('fullmat-cotton-2')).toBeDisabled();
  await cotton.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'true');
  await james.click();
  await expect(cotton).toBeDisabled();
  await ada.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'true');
  // Another press takes a second tile from the same stack, and the next one puts both back.
  await cotton.click();
  await expect(cotton).toContainText('×2');
  await expect(factory).toBeDisabled();
  await saveAuditShot(page, '09b-develop-on-the-mat');
  await cotton.click();
  await expect(cotton).toHaveAttribute('aria-pressed', 'false');
  // With one tile of the first level gone, the second level lies on top.
  await factory.click();
  await mat.getByTestId('fullmat-manufacturer-2').click();
  await expect(cotton).toBeDisabled();
  await mat.getByTestId('fullmat-manufacturer-2').click();
  await expect(cotton).toBeEnabled();
  await mat.getByTestId('btn-close-mat-modal').click();
  await expect(mat).toBeHidden();

  // The rail develops directly as well, and the arch confirms.
  const rail = page.getByTestId('develop-manufacturer');
  await expect(rail).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('develop-pottery')).toHaveCount(0);
  await rail.click();
  await expect(rail).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('action-confirm')).toBeDisabled();
  await rail.click();
  await expect(mat).toBeHidden();
  await page.getByTestId('btn-open-mat').press('m');
  await expect(factory).toHaveAttribute('aria-pressed', 'true');
  await confirm.click();
  await expect(mat).toBeHidden();
  await expect(page.getByTestId('turn-player-p2')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('action-arc')).toHaveAttribute('data-mode', 'idle');
  await switchTableThemeAndLanguage(page);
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

import { expect, test, type Page } from '@playwright/test';
import { buildLink, cards, draftAction, openHub } from './table.js';

async function reveal(page: Page, name: string) {
  const curtain = page.getByTestId('hotseat-curtain');
  await expect(curtain).toBeVisible();
  await expect(curtain.getByRole('heading')).toHaveText(name);
  await expect(cards(page)).toHaveCount(0);
  await page.getByTestId('hotseat-curtain-reveal').click();
  await expect(curtain).toBeHidden();
  await expect(page.getByTestId('hand-bar')).toHaveAccessibleName(`${name}의 손패`);
  await expect(cards(page)).toHaveCount(8);
}

test('two players share a private hotseat, build a canal and mill, undo, redo and pass', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  const html = page.locator('html');
  const start = page.getByTestId('btn-start-hotseat');
  await expect(html).toHaveAttribute('lang', 'ko');
  await expect(start).toHaveText('로컬 핫시트 시작');
  await page.getByTestId('nav-lang-toggle').click();
  await expect(html).toHaveAttribute('lang', 'en');
  await expect(start).toHaveText('Start local hotseat');
  await page.getByTestId('nav-lang-toggle').click();
  await expect(start).toHaveText('로컬 핫시트 시작');
  await expect(html).toHaveAttribute('data-theme', 'night');
  await page.getByTestId('nav-theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'day');
  await page.getByTestId('nav-theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'night');

  await page.getByTestId('hotseat-count-2').click();
  await page.getByTestId('hotseat-variant-standard').click();
  await page.getByTestId('hotseat-name-0').fill('Ada');
  await page.getByTestId('hotseat-name-1').fill('James');
  // Ada acts first and keeps a Birmingham card after discarding for the loan.
  await page.getByTestId('hotseat-seed').fill('canal-6');
  await page.getByTestId('hotseat-curtain-toggle').check();
  await start.click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'hotseat');
  await reveal(page, 'Ada');
  const round = page.getByTestId('table-round');
  const turn = page.getByTestId('table-turn');
  const cash = page.getByTestId('money-p1');
  await expect(round).toHaveText('운하 시대 · 1 / 10 라운드');
  await expect(turn).toHaveText('Ada의 차례 · 남은 행동 1회');
  await expect(cash).toHaveText('£17');
  await expect(page.getByTestId('income-p1')).toHaveText('0');
  await expect(page.getByTestId('btn-undo')).toBeDisabled();

  await draftAction(page, 'loan');
  await expect(page.getByTestId('preview-cash')).toHaveText('£17 → £47');
  await page.getByTestId('action-confirm').click();
  await reveal(page, 'James');
  await expect(cash).toHaveText('£47');
  await expect(page.getByTestId('income-p1')).toHaveText('-3');
  await expect(turn).toHaveText('James의 차례 · 남은 행동 1회');

  await buildLink(page, 'birmingham-oxford', 'p2', 3);
  await reveal(page, 'Ada');
  await expect(round).toHaveText('운하 시대 · 2 / 10 라운드');
  await expect(turn).toHaveText('Ada의 차례 · 남은 행동 2회');
  await expect(page.getByTestId('money-p2')).toHaveText('£14');
  await expect(cash).toHaveText('£44'); // First round's negative income settled.

  const mill = page.getByTestId('slot-birmingham-0');
  const card = page.getByTestId('card-location-birmingham-2');
  await page.getByTestId('action-build').click();
  await card.click();
  await expect(mill).toHaveAttribute('data-mark', 'build');
  await mill.click();
  await page.getByTestId('build-industry-cotton').click();
  await expect(page.getByTestId('preview-cost')).toHaveText('£12');
  await page.getByTestId('action-confirm').click();
  await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
  await expect(cash).toHaveText('£32');
  await expect(page.getByTestId('spent-p1')).toHaveText('£12');
  await expect(turn).toHaveText('Ada의 차례 · 남은 행동 1회');
  await expect(cards(page)).toHaveCount(7);

  await page.getByTestId('tab-mat').click();
  await expect(page.getByTestId('player-mat-panel')).toBeVisible();
  const stock = page.getByTestId('mat-cotton-1');
  await expect(stock).toHaveAttribute('data-left', '2');
  await page.getByTestId('mat-tab-p2').click();
  await expect(stock).toHaveAttribute('data-left', '3');
  await page.getByTestId('mat-tab-p1').click();
  await page.getByTestId('btn-undo').click();
  await expect(mill).not.toHaveAttribute('data-tile');
  await expect(stock).toHaveAttribute('data-left', '3');
  await expect(card).toBeVisible();
  await expect(cash).toHaveText('£44');
  await page.getByTestId('btn-redo').click();
  await expect(page.getByTestId('btn-redo')).toBeDisabled();
  await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
  await expect(stock).toHaveAttribute('data-left', '2');
  await expect(card).toHaveCount(0);
  await expect(cash).toHaveText('£32');

  await page.getByTestId('tab-action').click();
  await draftAction(page, 'pass');
  await page.getByTestId('action-confirm').click();
  await reveal(page, 'James');
  await expect(turn).toHaveText('James의 차례 · 남은 행동 2회');
  await expect(page.getByTestId('discard-count')).toHaveText('6');
  await expect(cash).toHaveText('£32');
  expect(errors).toEqual([]);
});

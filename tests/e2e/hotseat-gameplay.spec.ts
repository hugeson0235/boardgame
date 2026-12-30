import { expect, test, type Page } from '@playwright/test';
import { buildLink, cards, closeDrawer, draftAction, inMenu, openDrawerTab, openHub, openLocalModal, startHotseat, useMenu } from './table.js';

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
  const local = page.getByTestId('menu-local');
  const start = page.getByTestId('btn-start-hotseat');
  await expect(html).toHaveAttribute('lang', 'ko');
  await expect(local).toContainText('로컬 플레이');
  await page.getByTestId('nav-lang-toggle').click();
  await expect(html).toHaveAttribute('lang', 'en');
  await openLocalModal(page);
  await expect(start).toHaveText('Start local hotseat');
  await page.keyboard.press('Escape');
  await expect(start).toHaveCount(0);
  await page.getByTestId('nav-lang-toggle').click();
  await expect(local).toContainText('로컬 플레이');
  await openLocalModal(page);
  await expect(start).toHaveText('로컬 핫시트 시작');
  await page.keyboard.press('Escape');
  await expect(html).toHaveAttribute('data-theme', 'night');
  await page.getByTestId('nav-theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'day');
  await page.getByTestId('nav-theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'night');

  // Ada keeps a Birmingham card after discarding for the loan.
  await startHotseat(page, { curtain: true });
  await reveal(page, 'Ada');
  const round = page.getByTestId('table-round');
  const actions = page.getByTestId('action-counter');
  const expectTurn = async (id: string, done: number, total: number) => {
    await expect(page.getByTestId(`turn-player-${id}`)).toHaveAttribute('aria-current', 'true');
    await expect(actions).toHaveAttribute('data-done', String(done));
    await expect(actions).toHaveAttribute('data-total', String(total));
  };
  const cash = page.getByTestId('money-p1');
  await expect(round).toHaveText('운하 시대 · 1 / 10 라운드');
  await expectTurn('p1', 0, 1);
  await expect(cash).toHaveText('17');
  await expect(page.getByTestId('income-p1')).toHaveText('0');
  await inMenu(page, (menu) => expect(menu.getByTestId('btn-undo')).toBeDisabled());

  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await reveal(page, 'James');
  await expect(cash).toHaveText('47');
  await expect(page.getByTestId('income-p1')).toHaveText('-3');
  await expectTurn('p2', 0, 1);

  await buildLink(page, 'birmingham-oxford', 'p2');
  await reveal(page, 'Ada');
  await expect(round).toHaveText('운하 시대 · 2 / 10 라운드');
  await expectTurn('p1', 0, 2);
  await expect(page.getByTestId('money-p2')).toHaveText('14');
  await expect(cash).toHaveText('44'); // First round's negative income settled.

  const mill = page.getByTestId('slot-birmingham-0');
  const card = page.getByTestId('card-location-birmingham-2');
  await page.getByTestId('action-build').click();
  await card.click();
  await expect(mill).toHaveAttribute('data-mark', 'build');
  await mill.click();
  // One press on the industry's pill builds it.
  await page.getByTestId('build-industry-cotton').click();
  await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
  await expect(cash).toHaveText('32');
  await expect(page.getByTestId('spent-p1')).toHaveText('12');
  await expectTurn('p1', 1, 2);
  await expect(cards(page)).toHaveCount(7);

  await openDrawerTab(page, 'log');
  const log = page.getByTestId('action-log').getByRole('listitem');
  await expect(log).toHaveCount(3);
  // Undo and redo answer to the menu and to the keyboard alike.
  const expectBuilt = async (built: boolean) => {
    if (built) await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
    else await expect(mill).not.toHaveAttribute('data-tile');
    await expect(log).toHaveCount(built ? 3 : 2);
    await expect(card).toHaveCount(built ? 0 : 1);
    await expect(cash).toHaveText(built ? '32' : '44');
  };
  await useMenu(page, 'btn-undo');
  await expectBuilt(false);
  await useMenu(page, 'btn-redo');
  await expectBuilt(true);
  await inMenu(page, (menu) => expect(menu.getByTestId('btn-redo')).toBeDisabled());
  await page.keyboard.press('Control+z');
  await expectBuilt(false);
  await page.keyboard.press('Control+Shift+Z');
  await expectBuilt(true);

  await closeDrawer(page);
  await draftAction(page, 'pass');
  await page.getByTestId('action-confirm').click();
  await reveal(page, 'James');
  await expectTurn('p2', 0, 2);
  await expect(cash).toHaveText('32');
  expect(errors).toEqual([]);
});

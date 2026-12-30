import { expect, test } from '@playwright/test';
import { exportJson, importFromHub, placeLink, placeTile } from './sandbox.js';
import { buildLink, cards, closeDrawer, draftAction, inMenu, openDrawerTab, openHub, openSandboxModal, startHotseat, useMenu } from './table.js';

test('edit the sandbox, lay rail, replay two actions and round-trip a branch', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  await openSandboxModal(page);
  await page.getByTestId('sandbox-count-2').click();
  await page.getByTestId('btn-start-sandbox').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'sandbox');
  await openDrawerTab(page, 'sandbox');
  await expect(page.getByTestId('sandbox-editor-panel')).toBeVisible();
  await expect(page.getByTestId('drawer').getByRole('tab')).toHaveText(['기록', '편집']);
  await expect(page.getByTestId('board-era')).toHaveAttribute('data-era', 'canal');
  await page.getByTestId('sandbox-act-as').selectOption('p1');
  await page.getByTestId('sandbox-money').fill('52');
  await page.getByTestId('sandbox-money').press('Enter');
  const cash = page.getByTestId('money-p1');
  await expect(cash).toHaveText('52');
  await page.getByTestId('sandbox-markets').locator('summary').click();
  await page.getByTestId('sandbox-coal').fill('9');
  await page.getByTestId('sandbox-iron').fill('4');
  await expect(page.getByTestId('coal-market')).toHaveAttribute('data-count', '9');
  await expect(page.getByTestId('iron-market')).toHaveAttribute('data-count', '4');

  await placeTile(page, 'dudley:0', 'coal', 'p1');
  await placeLink(page, 'birmingham-dudley', 'p1');
  await page.getByTestId('sandbox-rail-jump').click();
  await expect(page.getByTestId('board-era')).toHaveAttribute('data-era', 'rail');
  await expect(page.getByTestId('sandbox-rail-jump')).toBeDisabled();
  // The canal is cleared, but the level II mine survives and supplies the first railway.
  const link = page.getByTestId('link-birmingham-dudley');
  await expect(link).not.toHaveAttribute('data-owner');
  await expect(page.getByTestId('slot-dudley-0')).toHaveAttribute('data-tile', 'coal-2');
  await closeDrawer(page);
  await buildLink(page, 'birmingham-dudley', 'p1');
  await expect(cash).toHaveText('47');
  await expect(cards(page)).toHaveCount(7);
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await expect(cash).toHaveText('77');
  await expect(page.getByTestId('income-p1')).toHaveText('-3');
  await openDrawerTab(page, 'sandbox');
  await expect(page.getByTestId('sandbox-editor-panel').getByTestId('hand-viewer')).toHaveValue('p2');
  await openDrawerTab(page, 'log');
  await expect(page.getByTestId('action-log').getByRole('listitem')).toHaveCount(2);

  const history = await exportJson(page, 'btn-export-table');
  expect(JSON.parse(history.buffer.toString())).toMatchObject({
    initialSnapshot: { era: 'rail', coalMarket: 9, ironMarket: 4, links: [] },
    actions: [
      { seq: 1, action: { type: 'network', linkIds: ['birmingham-dudley'], coalSources: ['dudley:0'] } },
      { seq: 2, action: { type: 'loan' } },
    ],
  });
  await importFromHub(page, history, 'replay');
  await expect(page.getByTestId('replay-scrubber')).toBeVisible();
  // Whose hand is seen, the branch and the export are in the drawer, and the row at the bottom is for the moves alone.
  for (const id of ['hand-viewer', 'btn-branch-sandbox', 'btn-export-json']) {
    await expect(page.getByTestId('drawer').getByTestId(id)).toBeVisible();
    await expect(page.getByTestId('replay-scrubber').getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByTestId('drawer-title')).toHaveText('게임 기록');
  await expect(page.getByTestId('drawer').getByRole('tab')).toHaveCount(0);
  const position = page.getByTestId('replay-range');
  await expect(position).toHaveValue('0');
  await expect(cash).toHaveText('52');
  await expect(link).not.toHaveAttribute('data-owner');
  await page.getByTestId('replay-next').click();
  await expect(link).toHaveAttribute('data-owner', 'p1');
  await expect(cash).toHaveText('47');
  await position.fill('2');
  await expect(cash).toHaveText('77');
  await expect(page.getByTestId('replay-next')).toBeDisabled();
  await page.getByTestId('replay-prev').click();
  await expect(position).toHaveValue('1');
  await expect(page.getByTestId('income-p1')).toHaveText('0');
  await page.getByTestId('btn-branch-sandbox').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'sandbox');
  await expect(page.getByTestId('replay-scrubber')).toHaveCount(0);
  await inMenu(page, async (menu) => {
    await expect(menu.getByTestId('btn-undo')).toBeDisabled();
    await expect(menu.getByTestId('btn-redo')).toBeDisabled();
  });
  await expect(cash).toHaveText('47');

  await openDrawerTab(page, 'sandbox');
  const branch = await exportJson(page, 'btn-export-json');
  expect(JSON.parse(branch.buffer.toString())).toMatchObject({
    actions: [],
    initialSnapshot: {
      era: 'rail', actionsRemaining: 1,
      links: [{ id: 'birmingham-dudley', ownerId: 'p1' }],
      boardTiles: [{ id: 'dudley:0', resources: 2 }],
    },
  });
  await importFromHub(page, branch, 'sandbox');
  await expect(cash).toHaveText('47');
  await expect(cards(page)).toHaveCount(7);
  await expect(page.getByTestId('action-loan')).toBeEnabled();
  await expect(link).toHaveAttribute('data-owner', 'p1');
  const restored = await exportJson(page, 'btn-export-table');
  expect(JSON.parse(restored.buffer.toString())).toEqual(JSON.parse(branch.buffer.toString()));
  expect(errors).toEqual([]);
});

test('sell, scout, develop and build by answering on the board', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  // The fixed deal has a cotton merchant with beer in Oxford and gives Ada a Stafford card.
  await startHotseat(page);
  await useMenu(page, 'btn-open-in-sandbox');
  await openDrawerTab(page, 'sandbox');
  await placeTile(page, 'birmingham:0', 'cotton', 'p1', 1);
  await placeTile(page, 'coalbrookdale:1', 'iron', 'p1');
  await placeTile(page, 'birmingham:2', 'iron', 'p2', 3);
  await placeLink(page, 'birmingham-oxford', 'p1');
  await closeDrawer(page);
  const step = page.getByTestId('action-step');
  const confirm = page.getByTestId('action-confirm');
  const turn = (id: string) => expect(page.getByTestId(`turn-player-${id}`)).toHaveAttribute('aria-current', 'true');

  await test.step('sell', async () => {
    const mill = page.getByTestId('slot-birmingham-0');
    const oxford = page.getByTestId('merchant-oxford-0');
    await expect(oxford).toHaveAttribute('data-beer', '1');
    await page.getByTestId('action-sell').click();
    await expect(step).toHaveText('판매 선택');
    await expect(mill).toHaveAttribute('data-mark', 'sell');
    await cards(page).first().click();
    // With the card chosen the hand sinks again, so nothing hides the southern towns.
    const fan = page.locator('.hand-fan');
    await expect(fan).toHaveAttribute('data-raised', 'false');
    await mill.click();
    await expect.poll(async () => {
      const buyer = (await oxford.boundingBox())!;
      return (await fan.boundingBox())!.y - buyer.y - buyer.height;
    }).toBeGreaterThan(0);
    await expect(step).toHaveText('확정 가능');
    await confirm.click();
    await expect(mill).toHaveAttribute('data-flipped', 'true');
    await expect(oxford).toHaveAttribute('data-beer', '0');
    await turn('p2');
  });
  await test.step('scout', async () => {
    await page.getByTestId('action-scout').click();
    for (let i = 0; i < 3; i++) {
      await expect(step).toHaveText(`카드 선택 (${i}/3)`);
      // Until its cards are chosen there is nothing to confirm.
      await expect(confirm).toHaveCount(0);
      await cards(page).nth(i).click();
    }
    await expect(step).toHaveText('확정 가능');
    await confirm.click();
    await expect(page.getByTestId('wild-location-count')).toHaveText('3');
    await expect(page.getByTestId('wild-industry-count')).toHaveText('3');
    await turn('p1');
  });

  const ours = page.getByTestId('slot-coalbrookdale-1');
  const theirs = page.getByTestId('slot-birmingham-2');
  await test.step('develop on the rail, with iron from the works pressed on the map', async () => {
    await page.getByTestId('action-develop').click();
    await cards(page).first().click();
    await page.getByTestId('btn-close-mat-modal').click();
    await page.getByTestId('develop-coal').click();
    await expect(step).toHaveText('철 공급처 선택');
    await expect(confirm).toBeDisabled();
    await expect(ours).toHaveAttribute('data-mark', 'source');
    await expect(theirs).toHaveAttribute('data-mark', 'source');
    await ours.click();
    await expect(step).toHaveText('확정 가능');
    await confirm.click();
    await expect(page.getByTestId('dock-industry-coal')).toContainText('II');
    await expect(page.getByTestId('action-counter')).toHaveAttribute('data-done', '1');
  });
  await test.step('build, with iron from the works pressed on the map', async () => {
    const site = page.getByTestId('slot-stafford-0');
    await site.click();
    await page.getByTestId('build-industry-brewery').click();
    await expect(page.getByTestId('action-wizard')).toHaveCount(0);
    await expect(step).toHaveText('철 공급처 선택');
    await theirs.click();
    await expect(step).toHaveText('확정 가능');
    await confirm.click();
    await expect(site).toHaveAttribute('data-tile', 'brewery-1');
    await turn('p2');
  });
  expect(errors).toEqual([]);
});

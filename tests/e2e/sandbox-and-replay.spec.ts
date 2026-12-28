import { expect, test } from '@playwright/test';
import { exportJson, importFromHub, placeLink, placeTile } from './sandbox.js';
import { buildLink, cards, closeDrawer, draftAction, openDrawerTab, openHub, openSandboxModal } from './table.js';

test('edit the sandbox, lay rail, replay two actions and round-trip a branch', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  await openSandboxModal(page);
  await page.getByTestId('sandbox-count-2').click();
  await page.getByTestId('btn-start-sandbox').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'sandbox');
  await openDrawerTab(page, 'sandbox');
  await expect(page.getByTestId('sandbox-editor-panel')).toBeVisible();
  await expect(page.getByTestId('board-era')).toHaveAttribute('data-era', 'canal');
  await page.getByTestId('sandbox-act-as').selectOption('p1');
  await page.getByTestId('sandbox-money').fill('52');
  await page.getByTestId('sandbox-money').press('Enter');
  const cash = page.getByTestId('money-p1');
  await expect(cash).toHaveText('£52');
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
  await buildLink(page, 'birmingham-dudley', 'p1', 5);
  await expect(cash).toHaveText('£47');
  await expect(cards(page)).toHaveCount(7);
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await expect(cash).toHaveText('£77');
  await expect(page.getByTestId('income-p1')).toHaveText('-3');
  await expect(page.getByTestId('hand-viewer')).toHaveValue('p2');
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
  const position = page.getByTestId('replay-range');
  await expect(position).toHaveValue('0');
  await expect(cash).toHaveText('£52');
  await expect(link).not.toHaveAttribute('data-owner');
  await page.getByTestId('replay-next').click();
  await expect(link).toHaveAttribute('data-owner', 'p1');
  await expect(cash).toHaveText('£47');
  await position.fill('2');
  await expect(cash).toHaveText('£77');
  await expect(page.getByTestId('replay-next')).toBeDisabled();
  await page.getByTestId('replay-prev').click();
  await expect(position).toHaveValue('1');
  await expect(page.getByTestId('income-p1')).toHaveText('0');
  await page.getByTestId('btn-branch-sandbox').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'sandbox');
  await expect(page.getByTestId('replay-scrubber')).toHaveCount(0);
  await expect(page.getByTestId('btn-undo')).toBeDisabled();
  await expect(page.getByTestId('btn-redo')).toBeDisabled();
  await expect(cash).toHaveText('£47');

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
  await expect(cash).toHaveText('£47');
  await expect(cards(page)).toHaveCount(7);
  await expect(page.getByTestId('action-loan')).toBeEnabled();
  await expect(link).toHaveAttribute('data-owner', 'p1');
  const restored = await exportJson(page, 'btn-export-table');
  expect(JSON.parse(restored.buffer.toString())).toEqual(JSON.parse(branch.buffer.toString()));
  expect(errors).toEqual([]);
});

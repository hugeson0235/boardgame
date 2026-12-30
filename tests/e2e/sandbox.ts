import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import type { Industry, LinkId } from '@boardgame/game-brass-birmingham';
import { closeDrawer, draftAction, openDrawerTab, openGameMenu, openSandboxModal } from './table.js';

export async function placeTile(page: Page, slot: string, industry: Industry, owner: string, level = 2) {
  await page.getByTestId('sandbox-slot').selectOption(slot);
  await page.getByTestId('sandbox-tile-owner').selectOption(owner);
  await page.getByTestId('sandbox-tile-industry').selectOption(industry);
  await page.getByTestId('sandbox-tile-level').selectOption(String(level));
  await page.getByTestId('sandbox-place-tile').click();
  const tile = page.getByTestId(`slot-${slot.replace(':', '-')}`);
  await expect(tile).toHaveAttribute('data-tile', `${industry}-${level}`);
}

export async function placeLink(page: Page, id: LinkId, owner: string) {
  await page.getByTestId('sandbox-link-select').selectOption(id);
  await page.getByTestId('sandbox-link-owner').selectOption(owner);
  await page.getByTestId('sandbox-place-link').click();
  await expect(page.getByTestId(`link-${id}`)).toHaveAttribute('data-owner', owner);
}

/** A game of its own is exported from its log, the sandbox from its editor. */
export async function exportJson(page: Page, tab: 'log' | 'sandbox') {
  const button = tab === 'log' ? 'btn-export-table' : 'btn-export-json';
  const drawer = page.getByTestId('drawer');
  const wasOpen = await drawer.getAttribute('data-open') === 'true';
  await openDrawerTab(page, tab);
  const pending = page.waitForEvent('download');
  await page.getByTestId(button).click();
  const download = await pending;
  if (!wasOpen) await closeDrawer(page);
  const name = download.suggestedFilename();
  expect(name).toMatch(/\.json$/);
  return { name, mimeType: 'application/json', buffer: await readFile(await download.path()) };
}

/** Takes the sandbox to the last action of the game, with these points on the way in, and plays it. */
export async function finishGame(page: Page, points: number[]) {
  // A table nobody has edited is saved as its deal alone. One edit makes it a position.
  await openDrawerTab(page, 'sandbox');
  await page.getByTestId('sandbox-money').fill('31');
  await page.getByTestId('sandbox-money').press('Enter');
  const file = await exportJson(page, 'sandbox');
  const doc = JSON.parse(file.buffer.toString());
  const state = doc.initialSnapshot;
  state.era = 'rail';
  state.round = { 2: 10, 3: 9, 4: 8 }[state.players.length as 2 | 3 | 4];
  state.currentPlayerIndex = state.turnOrder.length - 1;
  state.actionsRemaining = 1;
  // Nothing but the points tells the players apart.
  for (const [i, vp] of points.entries()) Object.assign(state.players[i], { vp, money: 17, incomeSpace: 10 });
  await importFromHub(page, { ...file, buffer: Buffer.from(JSON.stringify(doc)) }, 'sandbox');
  await page.getByTestId('toast').click();
  if (await page.getByTestId('drawer').getAttribute('data-open') === 'true') await closeDrawer(page);
  await draftAction(page, 'pass');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('score-modal')).toBeVisible();
}

// The title screen opens action histories in the scrubber and bare snapshots as playable sandboxes.
export async function importFromHub(page: Page, file: Awaited<ReturnType<typeof exportJson>>, mode: 'sandbox' | 'replay') {
  await openGameMenu(page);
  await page.getByTestId('btn-leave-table').click();
  await expect(page.getByTestId('page-hub')).toBeVisible();
  await openSandboxModal(page);
  await page.getByTestId('input-import-json').setInputFiles(file);
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', mode);
  await expect(page).toHaveURL(mode === 'replay' ? /#\/replay$/ : /#\/play$/);
}

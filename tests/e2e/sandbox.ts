import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import type { Industry, LinkId } from '@boardgame/game-brass-birmingham';
import { closeGameMenu, openGameMenu, openSandboxModal, revealInMenu } from './table.js';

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

export async function exportJson(page: Page, button: 'btn-export-table' | 'btn-export-json') {
  const inMenu = button === 'btn-export-table';
  if (inMenu) await revealInMenu(await openGameMenu(page), button);
  const pending = page.waitForEvent('download');
  await page.getByTestId(button).click();
  const download = await pending;
  if (inMenu) await closeGameMenu(page);
  const name = download.suggestedFilename();
  expect(name).toMatch(/\.json$/);
  return { name, mimeType: 'application/json', buffer: await readFile(await download.path()) };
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

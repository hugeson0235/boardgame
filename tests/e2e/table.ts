import { expect, type Page } from '@playwright/test';

export async function openHub(page: Page, errors: string[]) {
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.location().url} ${message.text()}`);
  });
  await page.goto('/');
  await expect(page.getByTestId('page-hub')).toBeVisible();
}

export function cards(page: Page) {
  return page.getByTestId('hand-bar').getByTestId(/^card-/);
}

export async function draftAction(page: Page, kind: 'loan' | 'pass' | 'network') {
  await page.getByTestId(`action-${kind}`).click();
  await cards(page).first().click();
  await expect(page.getByTestId('action-wizard')).toHaveAttribute('data-kind', kind);
}

export async function buildLink(page: Page, id: string, player: string, cost: number) {
  await draftAction(page, 'network');
  const link = page.getByTestId(`link-${id}`);
  await expect(link).toHaveAttribute('data-mark', 'link');
  // The center of the bounding box can miss a curved SVG path.
  await link.dispatchEvent('click');
  await expect(page.getByTestId('preview-cost')).toHaveText(`£${cost}`);
  await page.getByTestId('action-confirm').click();
  await expect(link).toHaveAttribute('data-owner', player);
}

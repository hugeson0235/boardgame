import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';

export async function openHub(page: Page, errors: string[]) {
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.location().url} ${message.text()}`);
  });
  await page.goto('/');
  await expect(page.getByTestId('page-hub')).toBeVisible();
}

async function openTitleModal(page: Page, item: string, modal: string) {
  await page.getByTestId(item).click();
  const dialog = page.getByTestId(modal);
  await expect(dialog).toBeVisible();
  return dialog;
}
export const openLocalModal = (page: Page) => openTitleModal(page, 'menu-local', 'modal-local-setup');
export const openOnlineModal = (page: Page) => openTitleModal(page, 'menu-online', 'modal-online');
export const openAuthModal = (page: Page) => openTitleModal(page, 'btn-auth-open', 'auth-modal');
export const openSandboxModal = (page: Page) => openTitleModal(page, 'menu-sandbox', 'modal-sandbox');

/** Ada and James on the fixed deal, straight to the table. Ada acts first and holds a Birmingham card. */
export async function startHotseat(page: Page, { curtain = false } = {}) {
  await openLocalModal(page);
  await page.getByTestId('hotseat-count-2').click();
  await page.getByTestId('hotseat-name-0').fill('Ada');
  await page.getByTestId('hotseat-name-1').fill('James');
  await page.getByTestId('hotseat-seed').fill('canal-6');
  await page.getByTestId('hotseat-curtain-toggle').setChecked(curtain);
  await page.getByTestId('btn-start-hotseat').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'hotseat');
}

/** Opens the menu by its button, which keeps an unfinished action. Escape would put that away first. */
export async function openGameMenu(page: Page) {
  await page.getByTestId('btn-game-menu').click();
  const menu = page.getByTestId('game-menu-modal');
  await expect(menu).toBeVisible();
  return menu;
}
export async function closeGameMenu(page: Page) {
  await page.getByTestId('btn-menu-resume').click();
  await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
}
export async function switchTableThemeAndLanguage(page: Page) {
  await openGameMenu(page);
  await page.getByTestId('nav-theme-toggle').click();
  await page.getByTestId('nav-lang-toggle').click();
  await closeGameMenu(page);
}

/** Presses a control of the game menu and returns to the table. A vote closes the menu by itself. */
export async function useMenu(page: Page, testId: string) {
  const menu = await openGameMenu(page);
  await menu.getByTestId(testId).click();
  await expect(menu).toHaveCount(0);
}
/** Looks into the menu without changing anything. */
export async function inMenu(page: Page, check: (menu: Locator) => Promise<void>) {
  const menu = await openGameMenu(page);
  await check(menu);
  await closeGameMenu(page);
}

/** What works on the record of the game stands in the log. Leaves the drawer as it was found, on the log. */
export async function inLog(page: Page, check: (log: Locator) => Promise<void>) {
  const drawer = page.getByTestId('drawer');
  const wasOpen = await drawer.getAttribute('data-open') === 'true';
  await openDrawerTab(page, 'log');
  await check(page.getByTestId('action-log'));
  if (!wasOpen && await drawer.getAttribute('data-open') === 'true') await closeDrawer(page);
}
export const useLog = (page: Page, testId: string) => inLog(page, (log) => log.getByTestId(testId).click());
/** Branches the hotseat game into the sandbox and opens the editor. */
export async function openInSandbox(page: Page) {
  await openDrawerTab(page, 'log');
  await page.getByTestId('btn-open-in-sandbox').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'sandbox');
  await openDrawerTab(page, 'sandbox');
}

/** Where there is only the log, the drawer has a title in place of tabs. */
export async function openDrawerTab(page: Page, tab: 'log' | 'sandbox' | 'chat') {
  const drawer = page.getByTestId('drawer');
  if (await drawer.getAttribute('data-open') === 'false') await page.getByTestId('btn-drawer-toggle').click();
  await expect(drawer).toHaveAttribute('data-open', 'true');
  if (tab === 'log' && await page.getByTestId('drawer-title').count()) return;
  await page.getByTestId(`tab-${tab}`).click();
  await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
}
/** In the sandbox this also ends editing, so board clicks play again. */
export async function closeDrawer(page: Page) {
  await page.getByTestId('tab-action').click();
  await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
}

/** `moving` keeps an animation where it is. Otherwise every animation is shown finished, which hides what fades out by itself. */
export async function saveAuditShot(page: Page, name: string, { moving = false } = {}) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => undefined)));
    // One frame to use the painting and one to show it.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const path = fileURLToPath(new URL(`../../test-results/visual-audit/${name}.png`, import.meta.url));
  await page.screenshot({ path, animations: moving ? 'allow' : 'disabled', scale: 'css' });
}
export const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

export function cards(page: Page) {
  return page.getByTestId('hand-bar').getByTestId(/^card-/);
}

/** Places the board lights up. An idle table has none, although its legal places still answer a press. */
export const litPlaces = (page: Page) => page.getByTestId('svg-board').locator('[data-mark]');
export async function expectSilentBoard(page: Page) {
  await expect(litPlaces(page)).toHaveCount(0);
  await expect(page.getByTestId('svg-board').locator('.gaslight')).toHaveCount(0);
  await expect(page.getByTestId('hover-preview')).toHaveCount(0);
}

/** Every picture inside has arrived and is a real one. */
export async function expectPainted(images: Locator, count: number) {
  await expect(images).toHaveCount(count);
  await expect.poll(() => images.evaluateAll((all) => all.filter((image) => !(image as HTMLImageElement).naturalWidth).length)).toBe(0);
}

export async function draftAction(page: Page, kind: 'loan' | 'pass' | 'network') {
  await page.getByTestId(`action-${kind}`).click();
  await cards(page).first().click();
  await expect(page.getByTestId('execution-arch')).toHaveAttribute('data-kind', kind);
}

export async function buildLink(page: Page, id: string, player: string) {
  await draftAction(page, 'network');
  const link = page.getByTestId(`link-${id}`);
  await expect(link).toHaveAttribute('data-mark', 'link');
  // The center of the bounding box can miss a curved SVG path.
  await link.dispatchEvent('click');
  await expect(link).toHaveAttribute('data-mark', 'selected');
  await page.getByTestId('action-confirm').click();
  await expect(link).toHaveAttribute('data-owner', player);
}

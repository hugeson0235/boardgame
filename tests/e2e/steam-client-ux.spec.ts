import { expect, test, type Page } from '@playwright/test';
import {
  cards, draftAction, horizontalOverflow, openGameMenu, openHub, openLocalModal, openOnlineModal, openSandboxModal,
  saveAuditShot, startHotseat,
} from './table.js';

const DESKTOP = [{ width: 1440, height: 900 }, { width: 1280, height: 720 }];
const MOBILE = { width: 390, height: 844 };
const BIRMINGHAM = 'card-location-birmingham-2';

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  await openHub(page, errors);
});
test.afterEach(() => expect(errors).toEqual([]));

/** The site header is the only thing that carries a way back to the title. */
async function expectNoSiteHeader(page: Page) {
  await expect(page.getByTestId('nav-home')).toHaveCount(0);
}

async function centerOf(page: Page, testId: string) {
  const box = (await page.getByTestId(testId).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Holds a card over a point without letting go. */
async function dragCard(page: Page, testId: string, to: { x: number; y: number }) {
  const from = await centerOf(page, testId);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 40, { steps: 4 });
  await expect(page.getByTestId('drag-card-ghost')).toBeVisible();
  await expect(page.getByTestId('drag-drop-zones')).toBeVisible();
  await page.mouse.move(to.x, to.y, { steps: 12 });
}

/** Printed places that a floating panel covers at the opening camera. */
function coveredPlaces(page: Page, panels: string[]) {
  return page.evaluate((selectors) => {
    const hud = selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector), (element) => ({
      name: selector, box: element.getBoundingClientRect(),
    }))).filter(({ box }) => box.width > 0);
    const places = document.querySelectorAll(
      '[data-testid^="city-"], [data-testid^="merchant-city-"], [data-testid$="-market"], [data-testid="board-era"]');
    return Array.from(places).flatMap((place) => {
      const a = place.getBoundingClientRect();
      return hud.filter(({ box: b }) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
        .map(({ name }) => `${place.getAttribute('data-testid')} under ${name}`);
    });
  }, panels);
}
const HUD = [
  '.table-crest', '[data-testid^="turn-player-"]', '[data-testid="progress-track"]', '.table-tools', '.board-zoom',
  '.fan-card', '.pile-bank', '.seal-grid',
];

test('the title screen fills every window and its three windows open and close', async ({ page }) => {
  for (const size of [...DESKTOP, MOBILE]) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      await expectNoSiteHeader(page);
      const hub = page.getByTestId('page-hub');
      expect(await hub.boundingBox()).toEqual({ x: 0, y: 0, ...size });
      await expect(hub.getByTestId('ambient-canvas')).toBeAttached();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      for (const id of ['menu-local', 'menu-online', 'menu-sandbox', 'nav-history', 'nav-leaderboard']) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 0.99 });
      }
      for (const open of [openLocalModal, openOnlineModal, openSandboxModal]) {
        const byKey = await open(page);
        const box = (await byKey.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        expect(await byKey.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await page.keyboard.press('Escape');
        await expect(byKey).toHaveCount(0);
        const byButton = await open(page);
        await byButton.getByRole('button', { name: '닫기' }).click();
        await expect(byButton).toHaveCount(0);
      }
    });
  }
});

for (const locale of ['ko', 'en']) test(`the board fills the window, clear of the floating panels, and the command bar comes and goes (${locale})`, async ({ page }) => {
  // Names and labels are longest in English.
  if (locale === 'en') await page.getByTestId('nav-lang-toggle').click();
  await startHotseat(page);
  const bar = page.getByTestId('action-wizard');
  for (const size of DESKTOP) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      await expectNoSiteHeader(page);
      expect(await page.getByTestId('svg-board').boundingBox()).toEqual({ x: 0, y: 0, ...size });
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('ambient-canvas')).toBeAttached();
      await expect(page.getByTestId('table-fx-layer')).toBeAttached();
      await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
      await expect(bar).toHaveCount(0);
      await expect.poll(() => coveredPlaces(page, HUD)).toEqual([]);

      await draftAction(page, 'loan');
      await page.mouse.move(size.width / 2, size.height / 2);
      await expect(bar).toBeInViewport({ ratio: 1 });
      await expect.poll(() => coveredPlaces(page, ['.command-bar'])).toEqual([]);
      const box = (await bar.boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThanOrEqual(2);
      const hand = (await cards(page).nth(3).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(hand.y + 1);
      await page.getByTestId('action-reset').click();
      await expect(bar).toHaveCount(0);

      await page.getByTestId('slot-birmingham-0').click();
      await expect(bar).toHaveAttribute('data-kind', 'build');
      await expect.poll(() => coveredPlaces(page, ['.command-bar'])).toEqual([]);
      await page.getByTestId('action-reset').click();
      await expect(bar).toHaveCount(0);
    });
  }
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('money-p1')).toHaveText('£47');
  await expect(page.getByTestId('cinematic-banner')).toBeVisible();
  await expect(bar).toHaveCount(0);
  // The banner is decoration: it leaves by itself.
  await expect(page.getByTestId('cinematic-banner')).toHaveCount(0);
});

test('a card dragged from the hand builds, borrows or returns without moving the board', async ({ page }) => {
  await startHotseat(page);
  const ghost = page.getByTestId('drag-card-ghost');
  const zones = page.getByTestId('drag-drop-zones');
  const bar = page.getByTestId('action-wizard');
  const board = page.getByTestId('svg-board');
  const mill = page.getByTestId('slot-birmingham-0');
  const camera = await board.getAttribute('viewBox');
  await expect(ghost).toHaveCount(0);
  await expect(zones).toHaveCount(0);

  await test.step('empty space', async () => {
    await dragCard(page, BIRMINGHAM, { x: 60, y: 560 });
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
    await expect(zones).toHaveCount(0);
    await expect(bar).toHaveCount(0);
    await expect(cards(page)).toHaveCount(8);
    await expect(board).toHaveAttribute('viewBox', camera!);
  });
  await test.step('Escape while holding', async () => {
    await dragCard(page, BIRMINGHAM, await centerOf(page, 'slot-birmingham-0'));
    await page.keyboard.press('Escape');
    await expect(ghost).toHaveCount(0);
    await page.mouse.up();
    await expect(bar).toHaveCount(0);
    await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
  });
  await test.step('the loan seal', async () => {
    const card = cards(page).first();
    const id = (await card.getAttribute('data-testid'))!;
    await dragCard(page, id, { x: 720, y: 500 });
    const loan = page.locator('[data-drop-action="loan"]');
    const box = (await loan.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await expect(loan).toHaveAttribute('data-target', 'true');
    await page.mouse.up();
    await expect(zones).toHaveCount(0);
    await expect(bar).toHaveAttribute('data-kind', 'loan');
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('preview-cash')).toHaveText('£17 → £47');
    await expect(page.getByTestId('action-confirm')).toBeEnabled();
    await page.getByTestId('action-reset').click();
    await expect(bar).toHaveCount(0);
  });
  await test.step('a building site', async () => {
    await dragCard(page, BIRMINGHAM, await centerOf(page, 'slot-birmingham-0'));
    await expect(page.getByTestId('hover-preview')).not.toHaveAttribute('data-slots', '0');
    await expect(ghost).toContainText('버밍엄');
    await saveAuditShot(page, '10-card-drag-drop');
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
    await expect(bar).toHaveAttribute('data-kind', 'build');
    await expect(mill).toHaveAttribute('data-mark', 'selected');
    await page.getByTestId('build-industry-cotton').click();
    await expect(page.getByTestId('preview-cost')).toHaveText('£12');
    await page.getByTestId('action-confirm').click();
    await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
    await expect(page.getByTestId('money-p1')).toHaveText('£5');
    await expect(bar).toHaveCount(0);
    await expect(board).toHaveAttribute('viewBox', camera!);
  });
});

test('a barrel opens its owner\'s mat and Escape opens a working game menu', async ({ page }) => {
  await startHotseat(page);
  const mat = page.getByTestId('physical-mat-modal');
  for (const id of ['p2', 'p1']) {
    await page.getByTestId(`turn-player-${id}`).click();
    await expect(mat).toBeVisible();
    await expect(mat.getByTestId(`fullmat-tab-${id}`)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(mat).toBeHidden();
  }

  const menu = page.getByTestId('game-menu-modal');
  // With an action under way, Escape puts that away first.
  await draftAction(page, 'loan');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('action-wizard')).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('btn-menu-resume')).toBeFocused();
  await expect(page.getByTestId('btn-leave-table')).toBeInViewport({ ratio: 0.99 });
  await page.mouse.move(0, 0);
  await saveAuditShot(page, '11-game-menu-overlay');

  for (const id of ['nav-sound-toggle', 'menu-ambient-toggle', 'menu-fx-toggle', 'btn-toggle-curtain']) {
    const toggle = page.getByTestId(id);
    const before = await toggle.getAttribute('aria-checked');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', before!);
  }
  await page.getByTestId('menu-volume').fill('0.3');
  await expect(page.getByTestId('menu-volume-value')).toHaveText('30%');
  const html = page.locator('html');
  await page.getByTestId('nav-theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'day');
  await page.getByTestId('nav-lang-toggle').click();
  await expect(html).toHaveAttribute('lang', 'en');
  await expect(menu).toContainText('Night');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await openGameMenu(page);
  await expect(page.getByTestId('menu-volume')).toHaveValue('0.3');
  await page.getByTestId('btn-menu-resume').click();
  await expect(menu).toHaveCount(0);
  await openGameMenu(page);
  await page.getByTestId('btn-leave-table').click();
  await expect(page.getByTestId('page-hub')).toBeVisible();
});

test('the table fits a phone', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await saveAuditShot(page, '12-mobile-title-390x844');
  await startHotseat(page);
  await expectNoSiteHeader(page);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const main = page.getByTestId('page-play');
  expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('svg-board')).toBeInViewport({ ratio: 0.99 });
  await saveAuditShot(page, '12-mobile-390x844');
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('action-confirm')).toBeInViewport({ ratio: 0.99 });
  await saveAuditShot(page, '12-mobile-confirm-390x844');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('money-p1')).toHaveText('£47');
});

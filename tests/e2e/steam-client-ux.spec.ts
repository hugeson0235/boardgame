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

/** Printed places inside the map SVG that a floating panel covers in overview mode. */
function coveredPlaces(page: Page, panels: string[]) {
  return page.evaluate((selectors) => {
    const hud = selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector), (element) => ({
      name: selector, box: element.getBoundingClientRect(),
    }))).filter(({ box }) => box.width > 0);
    const places = document.querySelectorAll(
      '[data-testid="svg-board"] [data-testid^="city-"], [data-testid="svg-board"] [data-testid^="merchant-city-"], [data-testid="svg-board"] [data-testid="board-era"]');
    return Array.from(places).flatMap((place) => {
      const a = place.getBoundingClientRect();
      return hud.filter(({ box: b }) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
        .map(({ name }) => `${place.getAttribute('data-testid')} under ${name}`);
    });
  }, panels);
}
const HUD = [
  '.steam-crest', '.steam-command', '.steam-tabs', '[data-testid^="turn-player-"]', '.steam-market-tower',
  '.steam-rail', '.steam-arc', '.board-zoom', '.fan-card',
];

/** Visible text and accessible labels containing Latin letters, apart from those the caller expects. */
function latinText(page: Page, root: string, allowed: RegExp) {
  return page.evaluate(({ root, source }) => {
    const allow = new RegExp(source, 'g');
    const texts = Array.from(document.querySelectorAll(root), (element) => [
      ...Array.from(element.querySelectorAll('title, text, option'), (node) => node.textContent ?? ''),
      ...(element instanceof HTMLElement ? element.innerText.split('\n') : []),
      ...Array.from(element.querySelectorAll('[title], [aria-label], [placeholder]'), (node) =>
        ['title', 'aria-label', 'placeholder'].map((name) => node.getAttribute(name) ?? '')).flat(),
    ]).flat();
    return [...new Set(texts.filter((text) => /[A-Za-z]/.test(text.replace(allow, ''))))];
  }, { root, source: allowed.source });
}
/** Player names, tile levels and keycaps are the same in both languages. */
const UNIVERSAL = /Ada|James|\b[IV]+\b|\((?:M|N|Esc)\)|\bM\b|\bEsc\b|\bEN\b/;

test('Korean mode shows no English anywhere, and English mode no Korean', async ({ page }) => {
  const board = page.getByTestId('svg-board');
  const mat = page.getByTestId('physical-mat-modal');
  expect(await latinText(page, '[data-testid="page-hub"]', UNIVERSAL)).toEqual([]);
  await expect(page).toHaveTitle('브라스: 버밍엄');
  for (const open of [openLocalModal, openOnlineModal, openSandboxModal]) {
    await open(page);
    expect(await latinText(page, 'dialog[open]', UNIVERSAL)).toEqual([]);
    await page.keyboard.press('Escape');
  }
  await startHotseat(page);

  await test.step('board, hand and HUD', async () => {
    await expect(board.locator('.place-subname')).toHaveCount(0);
    const places = board.locator('.place-name');
    await expect(places).toHaveCount(27);
    for (const name of await places.allTextContents()) expect(name).toMatch(/^[가-힣 ]+$/);
    await expect(board.getByTestId('city-kidderminster').locator('.place-name')).toHaveText('키더민스터');
    await expect(board.getByTestId('merchant-city-shrewsbury').locator('.place-name')).toHaveText('슈루즈베리');
    const faces = await cards(page).locator('.card-nameplate').allTextContents();
    expect(faces).toHaveLength(8);
    for (const face of faces) expect(face).toMatch(/^[가-힣 ]+$/);
    expect(await latinText(page, '[data-testid="page-play"]', UNIVERSAL)).toEqual([]);
  });
  await test.step('physical mat', async () => {
    await page.getByTestId('btn-open-mat').click();
    const headings = mat.locator('[data-testid^="fullmat-zone-"] h3');
    await expect(headings).toHaveCount(6);
    for (const heading of await headings.allTextContents()) expect(heading).toMatch(/^[가-힣 ]+\d+개 남음$/);
    await expect(mat.locator('svg text').filter({ hasText: '승점' })).toHaveCount(1);
    expect(await latinText(page, '[data-testid="physical-mat-modal"]', UNIVERSAL)).toEqual([]);
    await page.keyboard.press('Escape');
  });
  await test.step('game menu and drawer', async () => {
    const menu = await openGameMenu(page);
    expect(await latinText(page, '[data-testid="game-menu-modal"]', UNIVERSAL)).toEqual([]);
    await page.getByTestId('nav-lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(menu).toContainText('Export JSON');
    await page.getByTestId('btn-menu-resume').click();
  });
  await test.step('English', async () => {
    await expect(page).toHaveTitle('Brass: Birmingham');
    await expect(board.locator('.place-subname')).toHaveCount(0);
    for (const name of await board.locator('.place-name').allTextContents()) expect(name).not.toMatch(/[가-힣]/);
    for (const face of await cards(page).locator('.card-nameplate').allTextContents()) expect(face).not.toMatch(/[가-힣]/);
  });
});

test('the camera slides one finished picture and redraws it only when it stops', async ({ page }) => {
  await startHotseat(page);
  const board = page.getByTestId('svg-board');
  const size = DESKTOP[0]!;
  /** Where a town is, by the matrix the effect layers use and by the browser's own layout. */
  const place = () => page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('[data-testid="svg-board"]')!;
    const slot = svg.querySelector<SVGGElement>('[data-testid="slot-walsall-0"] rect')!;
    const box = slot.getBoundingClientRect();
    const point = new DOMPoint(610, 616).matrixTransform(svg.getScreenCTM()!);
    return { x: box.x, y: box.y, width: box.width, mapX: point.x, mapY: point.y, viewBox: svg.getAttribute('viewBox'), transform: svg.style.transform };
  });
  const settled = () => expect.poll(async () => (await place()).transform).toBe('');
  await settled();

  await test.step('drag', async () => {
    const before = await place();
    await page.mouse.move(700, 400);
    await page.mouse.down();
    await page.mouse.move(790, 450, { steps: 6 });
    await expect.poll(async () => (await place()).x - before.x).toBeCloseTo(90, 0);
    const held = await place();
    expect(held.viewBox).toBe(before.viewBox);
    expect(held.transform).toContain('translate3d');
    expect(held.mapX - before.mapX).toBeCloseTo(90, 0);
    expect(held.mapY - before.mapY).toBeCloseTo(50, 0);
    await page.mouse.up();
    await settled();
    const after = await place();
    expect(after.viewBox).not.toBe(before.viewBox);
    // Redrawing must not make the map jump.
    expect(after.x).toBeCloseTo(held.x, 0);
    expect(after.y).toBeCloseTo(held.y, 0);
    expect(after.mapX).toBeCloseTo(held.mapX, 0);
    expect(await board.boundingBox()).toEqual({ x: 0, y: 0, ...size });
  });
  await test.step('wheel', async () => {
    const before = await place();
    await page.mouse.move(before.mapX, before.mapY);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await place()).width / before.width).toBeCloseTo(Math.exp(0.6), 1);
    await settled();
    const after = await place();
    expect(after.viewBox).not.toBe(before.viewBox);
    expect(after.width / before.width).toBeCloseTo(Math.exp(0.6), 1);
    // The point under the wheel stays where it is.
    expect(Math.abs(after.mapX - before.mapX)).toBeLessThan(1);
    expect(Math.abs(after.mapY - before.mapY)).toBeLessThan(1);
  });
  await test.step('a press stops a glide where it is', async () => {
    await page.getByTestId('board-zoom-reset').click();
    await page.mouse.move(700, 400);
    await page.mouse.down();
    await settled();
    const stopped = await place();
    await page.waitForTimeout(400);
    expect(await place()).toEqual(stopped);
    await page.mouse.up();
  });
  await test.step('reduced motion jumps', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const preset = page.getByTestId('board-zoom-reset');
    const from = await preset.getAttribute('data-overview');
    await preset.evaluate((button: HTMLButtonElement) => button.click());
    await expect(preset).toHaveAttribute('data-overview', from === 'true' ? 'false' : 'true');
    expect((await place()).transform).toBe('');
  });
});

test('the title screen fills every window, keeps all five menu buttons uniform, and opens its three modals', async ({ page }) => {
  const menuIds = ['menu-local', 'menu-online', 'menu-sandbox', 'nav-history', 'nav-leaderboard'] as const;
  for (const size of [...DESKTOP, MOBILE]) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      await expectNoSiteHeader(page);
      const hub = page.getByTestId('page-hub');
      expect(await hub.boundingBox()).toEqual({ x: 0, y: 0, ...size });
      await expect(hub.getByTestId('ambient-canvas')).toBeAttached();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      const heights: number[] = [];
      for (const id of menuIds) {
        const button = page.getByTestId(id);
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 0.99 });
        heights.push((await button.boundingBox())!.height);
      }
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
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
  const music = page.getByTestId('nav-music-toggle');
  await expect(music).toHaveAttribute('aria-pressed', 'false');
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed', 'true');
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed', 'false');
});

for (const locale of ['ko', 'en']) test(`the endless map pans freely, clears floating HUD in overview, and toggles markets, legend and command bar (${locale})`, async ({ page }) => {
  // Names and labels are longest in English.
  if (locale === 'en') await page.getByTestId('nav-lang-toggle').click();
  await startHotseat(page);
  const bar = page.getByTestId('action-wizard');
  const board = page.getByTestId('svg-board');
  const preset = page.getByTestId('board-zoom-reset');
  for (const size of DESKTOP) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      await expectNoSiteHeader(page);
      expect(await board.boundingBox()).toEqual({ x: 0, y: 0, ...size });
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('ambient-canvas')).toBeAttached();
      await expect(page.getByTestId('table-fx-layer')).toBeAttached();
      await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
      await expect(bar).toHaveCount(0);
      await expect(preset).toHaveAttribute('data-overview', 'false');

      // Dragging the map pans the camera smoothly without moving the page.
      const beforeDrag = await board.getAttribute('viewBox');
      await page.mouse.move(size.width * 0.5, size.height * 0.45);
      await page.mouse.down();
      await page.mouse.move(size.width * 0.5 + 90, size.height * 0.45 + 50, { steps: 6 });
      await page.mouse.up();
      await expect(board).not.toHaveAttribute('viewBox', beforeDrag!);

      // Overview mode fits the whole printed map clear of every floating HUD cluster.
      await preset.click();
      await expect(preset).toHaveAttribute('data-overview', 'true');
      await expect.poll(() => coveredPlaces(page, HUD)).toEqual([]);

      await draftAction(page, 'loan');
      await page.mouse.move(size.width / 2, size.height / 2);
      await expect(bar).toBeInViewport({ ratio: 1 });
      const box = (await bar.boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThanOrEqual(4);
      const hand = (await cards(page).nth(3).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(hand.y + 1);
      await expect(page.getByTestId('execution-arch')).toBeVisible();
      await page.getByTestId('action-reset').click();
      await expect(bar).toHaveCount(0);

      await page.getByTestId('slot-birmingham-0').click();
      await expect(bar).toHaveAttribute('data-kind', 'build');
      await expect(bar).toHaveAttribute('data-view', 'picker');
      await expect(page.getByTestId('build-industry-cotton')).toBeVisible();
      await page.getByTestId('action-reset').click();
      await expect(bar).toHaveCount(0);

      await preset.click();
      await expect(preset).toHaveAttribute('data-overview', 'false');
    });
  }

  // MarketDock price ladder and LegendPopover open and close on demand.
  await page.getByTestId('btn-market-expand').click();
  await expect(page.getByTestId('btn-market-expand')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('market-prices')).toHaveAttribute('aria-hidden', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('btn-market-expand')).toHaveAttribute('aria-expanded', 'false');

  await page.getByTestId('btn-legend').click();
  await expect(page.getByTestId('legend-popover')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('legend-popover')).toHaveCount(0);

  // Network/coal overlay cycles via button and hotkey N.
  const netBtn = page.getByTestId('btn-network-overlay');
  const netSvg = page.getByTestId('network-overlay');
  await expect(netBtn).toHaveAttribute('data-mode', 'off');
  await expect(netSvg).toHaveAttribute('data-mode', 'off');
  await netBtn.click();
  await expect(netSvg).toHaveAttribute('data-mode', 'network');
  await page.keyboard.press('n');
  await expect(netSvg).toHaveAttribute('data-mode', 'coal');
  await page.keyboard.press('n');
  await expect(netSvg).toHaveAttribute('data-mode', 'off');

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
  await test.step('a building site and opponent turn playback', async () => {
    await dragCard(page, BIRMINGHAM, await centerOf(page, 'slot-birmingham-0'));
    await expect(page.getByTestId('hover-preview')).not.toHaveAttribute('data-slots', '0');
    await expect(ghost).toContainText('버밍엄');
    await saveAuditShot(page, '10-card-drag-drop');
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
    await expect(board).toHaveAttribute('viewBox', camera!);
    await expect(bar).toHaveAttribute('data-kind', 'build');
    await expect(mill).toHaveAttribute('data-mark', 'selected');
    await page.getByTestId('build-industry-cotton').click();
    await expect(page.getByTestId('preview-cost')).toHaveText('£12');
    await page.getByTestId('action-confirm').click();
    await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
    await expect(page.getByTestId('money-p1')).toHaveText('£5');
    await expect(bar).toHaveCount(0);
    // Completing the turn hands off to James and replays Ada's move with a focus reticle.
    await expect(page.getByTestId('turn-playback-bar')).toBeVisible();
    await expect(page.getByTestId('turn-focus-reticle')).toBeVisible();
    await saveAuditShot(page, '13-turn-playback-overlay');
    await expect(page.getByTestId('turn-playback-bar')).toHaveCount(0);
    // Manual replay restarts the recap and Skip dismisses it immediately.
    await expect(page.getByTestId('btn-replay-turn')).toBeEnabled();
    await page.getByTestId('btn-replay-turn').click();
    await expect(page.getByTestId('turn-playback-bar')).toBeVisible();
    await page.getByTestId('btn-skip-playback').click();
    await expect(page.getByTestId('turn-playback-bar')).toHaveCount(0);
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

  for (const id of ['menu-music-toggle', 'nav-sound-toggle', 'menu-ambient-toggle', 'menu-fx-toggle', 'menu-camera-toggle', 'btn-toggle-curtain']) {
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

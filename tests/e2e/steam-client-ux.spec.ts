import { expect, test, type Page } from '@playwright/test';
import {
  cards, draftAction, horizontalOverflow, openGameMenu, openHub, openLocalModal, openOnlineModal, openSandboxModal,
  closeDrawer, closeGameMenu, expectPainted, expectSilentBoard, inLog, inMenu, litPlaces, openAuthModal, openDrawerTab, openInSandbox,
  saveAuditShot, startHotseat, useLog,
} from './table.js';
import { placeTile } from './sandbox.js';

const FULL_HD = { width: 1920, height: 1080 };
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
  // Only the top of a tucked card is on the screen, so it is taken by its name.
  from.y = Math.min(from.y, page.viewportSize()!.height - 24);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 40, { steps: 4 });
  await expect(page.getByTestId('drag-card-ghost')).toBeVisible();
  await page.mouse.move(to.x, to.y, { steps: 12 });
}

/** Printed places inside the map SVG that a floating panel covers in overview mode. */
function coveredPlaces(page: Page, panels: string[]) {
  return page.evaluate((selectors) => {
    const hud = selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector), (element) => ({
      name: selector, box: element.getBoundingClientRect(),
    }))).filter(({ box }) => box.width > 0);
    const places = document.querySelectorAll(
      '[data-testid="svg-board"] [data-testid^="city-"], [data-testid="svg-board"] [data-testid^="merchant-city-"]');
    return Array.from(places).flatMap((place) => {
      const a = place.getBoundingClientRect();
      return hud.filter(({ box: b }) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
        .map(({ name }) => `${place.getAttribute('data-testid')} under ${name}`);
    });
  }, panels);
}
const HUD = [
  '.steam-cog', '.steam-ribbon', '.steam-swag', '.steam-counters', '.steam-tabs', '[data-testid^="turn-player-"]', '.steam-market-tower',
  '.steam-rail', '.steam-arc', '.fan-card',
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
/** Player names and tile levels are the same in both languages. */
const UNIVERSAL = /Ada|James|\b[IV]+\b/;

test('Korean mode shows no English anywhere, and English mode no Korean', async ({ page }) => {
  const board = page.getByTestId('svg-board');
  const mat = page.getByTestId('physical-mat-modal');
  expect(await latinText(page, '[data-testid="page-hub"]', UNIVERSAL)).toEqual([]);
  await expect(page).toHaveTitle('브라스: 버밍엄');
  for (const open of [openLocalModal, openOnlineModal, openSandboxModal, openAuthModal]) {
    await open(page);
    expect(await latinText(page, 'dialog[open]', UNIVERSAL)).toEqual([]);
    await page.keyboard.press('Escape');
  }
  await startHotseat(page);

  await test.step('board, hand and HUD', async () => {
    await expect(board.locator('.place-subname')).toHaveCount(0);
    const places = board.locator('.place-name');
    await expect(places).toHaveCount(25); // Twenty towns and five merchants. The two farms carry no name.
    for (const name of await places.allTextContents()) expect(name).toMatch(/^[가-힣 ]+$/);
    await expect(board.getByTestId('city-kidderminster').locator('.place-name')).toHaveText('키더민스터');
    await expect(board.getByTestId('merchant-city-shrewsbury').locator('.place-name')).toHaveText('슈루즈베리');
    // A town is named on its ribbon. An industry card carries pictures, and its name is there for assistive technology.
    await expect(cards(page)).toHaveCount(8);
    for (const card of await cards(page).all()) await expect(card).toHaveAccessibleName(/^[가-힣 /]+$/);
    const towns = page.getByTestId('hand-bar').locator('[data-card-type="location"]');
    const ribbons = await towns.locator('.card-banner').allTextContents();
    expect(ribbons).toHaveLength(await towns.count());
    for (const name of ribbons) expect(name).toMatch(/^[가-힣 ]+$/);
    expect(await latinText(page, '[data-testid="page-play"]', UNIVERSAL)).toEqual([]);
  });
  await test.step('physical mat', async () => {
    await page.getByTestId('btn-open-mat').click();
    // The tiles speak for themselves; only assistive technology hears what each stack is.
    await expect(mat.locator('[data-testid^="fullmat-zone-"]')).toHaveCount(6);
    for (const zone of await mat.locator('[data-testid^="fullmat-zone-"]').all()) await expect(zone).toHaveAccessibleName(/^[가-힣 ]+$/);
    await expect(mat.getByRole('heading')).toHaveText(['개인 보드']);
    expect(await latinText(page, '[data-testid="physical-mat-modal"]', UNIVERSAL)).toEqual([]);
    await page.keyboard.press('Escape');
  });
  await test.step('game menu and drawer', async () => {
    await openDrawerTab(page, 'log');
    expect(await latinText(page, '[data-testid="drawer"]', UNIVERSAL)).toEqual([]);
    await page.getByTestId('tab-action').click();
    const menu = await openGameMenu(page);
    expect(await latinText(page, '[data-testid="game-menu-modal"]', UNIVERSAL)).toEqual([]);
    await page.getByTestId('nav-lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(menu).toContainText('Return to game');
    await expect(page.getByTestId('nav-lang-toggle')).toHaveText('LanguageEnglish한국어');
    await closeGameMenu(page);
    await inLog(page, (log) => expect(log.getByTestId('btn-export-table')).toHaveText('Export JSON'));
  });
  await test.step('English', async () => {
    await expect(page).toHaveTitle('Brass: Birmingham');
    await expect(board.locator('.place-subname')).toHaveCount(0);
    for (const name of await board.locator('.place-name').allTextContents()) expect(name).not.toMatch(/[가-힣]/);
    for (const card of await cards(page).all()) await expect(card).not.toHaveAccessibleName(/[가-힣]/);
    for (const name of await cards(page).locator('.card-banner').allTextContents()) expect(name).not.toMatch(/[가-힣]/);
  });
});

test('the idle board is silent and lights only what a card or an action can use', async ({ page }) => {
  await startHotseat(page);
  const mill = page.getByTestId('slot-birmingham-0');
  await expectSilentBoard(page);

  await test.step('hovering or selecting a card', async () => {
    await page.getByTestId(BIRMINGHAM).hover();
    await expect(page.getByTestId('hover-preview')).not.toHaveAttribute('data-slots', '0');
    await page.mouse.move(700, 300);
    await expectSilentBoard(page);
    await page.getByTestId(BIRMINGHAM).click();
    await expect(mill).toHaveAttribute('data-mark', 'build');
    await page.keyboard.press('Escape');
    await page.mouse.move(700, 300);
    await expectSilentBoard(page);
  });
  await test.step('choosing an action', async () => {
    await page.getByTestId('action-network').click();
    await expect(page.getByTestId('link-birmingham-dudley')).toHaveAttribute('data-mark', 'link');
    await expect(litPlaces(page)).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await expectSilentBoard(page);
  });
  await test.step('pressing the unlit board first', async () => {
    await mill.click();
    await expect(page.getByTestId('action-wizard')).toHaveAttribute('data-kind', 'build');
    await page.keyboard.press('Escape');
    await page.getByTestId('link-birmingham-dudley').dispatchEvent('click');
    await expect(page.getByTestId('execution-arch')).toHaveAttribute('data-kind', 'network');
    await page.keyboard.press('Escape');
    await expectSilentBoard(page);
  });
});

test('every kind of card is painted, and its ribbon holds the longest names', async ({ page }) => {
  await openSandboxModal(page);
  await page.getByTestId('sandbox-count-2').click();
  await page.getByTestId('btn-start-sandbox').click();
  await openDrawerTab(page, 'sandbox');
  const editor = page.getByTestId('sandbox-hand');
  await editor.locator('summary').click();
  const held = editor.locator('ul button');
  await expect(held).toHaveCount(8);
  for (let left = 7; left >= 0; left--) {
    await held.first().click();
    await expect(held).toHaveCount(left);
  }
  const hand = ['버튼온트렌트', '스토크온트렌트', '콜브룩데일', '만능 지역', '만능 산업', '제철소', '방직소 / 제조 공장'];
  for (const label of hand) await page.getByTestId('sandbox-add-card').selectOption({ label });
  await closeDrawer(page);
  await expect(cards(page)).toHaveCount(hand.length);

  const face = (type: string) => page.getByTestId('hand-bar').locator(`[data-card-type="${type}"]`);
  await expectPainted(face('location').locator('.card-painting[src*="/cards/region-"]'), 3);
  await expectPainted(face('industry').locator('.card-painting[src*="/cards/ind-"]'), 3);
  await expectPainted(face('wild-location').locator('.card-painting[src$="/cards/wild-location.webp"]'), 1);
  await expectPainted(face('wild-industry').locator('.card-painting[src$="/cards/wild-industry.webp"]'), 1);
  await expectPainted(cards(page).locator('.card-filigree'), hand.length);
  await expect(face('industry').locator('.card-medallion')).toHaveCount(3);
  await expect(face('industry').locator('.card-banner')).toHaveCount(0);
  await expect(cards(page).locator('.card-window[data-split="true"]')).toHaveCount(1);

  for (const locale of ['ko', 'en']) {
    if (locale === 'en') await inMenu(page, (menu) => menu.getByTestId('nav-lang-toggle').click());
    await page.evaluate(() => document.fonts.ready);
    const spilled = await cards(page).locator('.card-banner').evaluateAll((ribbons) => ribbons.flatMap((ribbon) => {
      const text = ribbon.firstElementChild!.getBoundingClientRect();
      const box = ribbon.getBoundingClientRect();
      return text.left < box.left - 1 || text.right > box.right + 1 || text.height > box.height ? [ribbon.textContent] : [];
    }));
    expect(spilled, `Names wider than their ribbon (${locale})`).toEqual([]);
  }
});

test('the income track hangs from its tab as a ledger from +30 to -10', async ({ page }) => {
  await startHotseat(page);
  const track = page.getByTestId('progress-track');
  await expect(track).toHaveCount(0);
  await page.getByTestId('progress-toggle').click();
  await expect(track).toHaveAttribute('data-expanded', 'true');
  const levels = await track.locator('[data-income-level]').evaluateAll((rows) => rows.map((row) => Number(row.getAttribute('data-income-level'))));
  expect(levels).toEqual(Array.from({ length: 41 }, (_, i) => 30 - i));
  const spaces = await track.locator('[data-income-space]').evaluateAll((all) => all.map((space) => Number(space.getAttribute('data-income-space'))));
  expect(spaces).toEqual(Array.from({ length: 100 }, (_, i) => 99 - i));

  for (const [id, name] of [['p1', 'Ada'], ['p2', 'James']] as const) {
    const token = track.locator('[data-income-space="10"]').getByTestId(`income-token-${id}`);
    await expect(token).toHaveAccessibleName(new RegExp(name));
    await expectPainted(token.locator('img'), 1);
  }
  await expect(track.locator('[data-current="true"]')).toHaveAttribute('data-income-level', '0');
  await expect(track.locator('[data-current="true"]')).toBeInViewport({ ratio: 0.99 });
  await page.getByTestId('progress-close').click();
  await expect(track).toHaveCount(0);

  // A loan costs three levels, and the token moves down with them.
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('turn-player-p2')).toHaveAttribute('aria-current', 'true');
  await page.getByTestId('progress-toggle').click();
  await expect(track.locator('[data-income-level="-3"]').getByTestId('income-token-p1')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(track).toHaveCount(0);
  await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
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
    // The middle of Walsall in map units, as in BOXES.walsall.
    const point = new DOMPoint(591, 648).matrixTransform(svg.getScreenCTM()!);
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
    await page.mouse.move(700, 400);
    await page.keyboard.press('0');
    await page.mouse.down();
    await settled();
    const stopped = await place();
    await page.waitForTimeout(400);
    expect(await place()).toEqual(stopped);
    await page.mouse.up();
  });
  await test.step('reduced motion jumps', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [key, overview] of [['0', 'true'], ['+', 'false'], ['Home', 'true']] as const) {
      await page.keyboard.press(key);
      await expect(board).toHaveAttribute('data-overview', overview);
      expect((await place()).transform).toBe('');
    }
  });
});

/** The five entries of the title, by what a player can see of them. */
const pillSizes = (page: Page) => page.locator('[data-testid="page-hub"] .title-pill').evaluateAll((all) => all.map((pill) => {
  const { width, height } = pill.getBoundingClientRect();
  return `${pill.getAttribute('data-testid')} ${Math.round(width)}x${Math.round(height)}`;
}));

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
      const [heights, widths]: [number[], number[]] = [[], []];
      for (const id of menuIds) {
        const button = page.getByTestId(id);
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 0.99 });
        const { width, height } = (await button.boundingBox())!;
        heights.push(height);
        widths.push(width);
      }
      for (const sides of [heights, widths]) expect(Math.max(...sides) - Math.min(...sides)).toBeLessThanOrEqual(1);
      for (const open of [openLocalModal, openOnlineModal, openSandboxModal]) {
        const byKey = await open(page);
        const box = (await byKey.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        expect(await byKey.locator('.steam-modal-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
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

test('a saved game waits in its own window and leaves the title as it is', async ({ page }) => {
  const resume = page.getByTestId('btn-resume-local');
  const before = await pillSizes(page);
  expect(before).toHaveLength(5);
  await openLocalModal(page);
  await expect(resume).toHaveCount(0);
  await expect(page.getByTestId(/^hotseat-variant-/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await startHotseat(page);
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await openGameMenu(page);
  await page.getByTestId('btn-leave-table').click();
  await expect(page.getByTestId('page-hub')).toBeVisible();
  expect(await pillSizes(page)).toEqual(before);
  await expect(resume).toHaveCount(0);
  await openSandboxModal(page);
  await expect(resume).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openLocalModal(page);
  await resume.click();
  await expect(page.getByTestId('money-p1')).toHaveText('47');
});

test('signing in asks for an email, and offers Google only where the server has it', async ({ page }) => {
  const modal = await openAuthModal(page);
  await expect(page.getByTestId('auth-email')).toBeFocused();
  await expect(modal.locator('input')).toHaveCount(2);
  for (const id of ['auth-username', 'auth-identifier', 'btn-google', 'google-note']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId('auth-tab-register').click();
  await expect(modal.locator('input')).toHaveCount(3);
  await page.keyboard.press('Escape');

  await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
  await page.route('**/api/auth/google', (route) => route.fulfill({ body: 'Google', contentType: 'text/plain' }));
  await page.reload();
  await openAuthModal(page);
  const google = page.getByTestId('btn-google');
  await expect(google).toHaveText('구글로 계속하기');
  await expect(google).toBeEnabled();
  expect((await google.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await google.click();
  await expect(page).toHaveURL(/\/api\/auth\/google$/);
});

test('the table carries only what the Steam client shows', async ({ page }) => {
  await startHotseat(page);
  const main = page.getByTestId('page-play');
  await expect(main.getByTestId('table-round')).toBeVisible();
  await expect(main.getByTestId('board-era')).toHaveAttribute('data-era', 'canal');
  for (const id of ['deck-count', 'wild-location-count', 'wild-industry-count']) await expect(main.getByTestId(id)).toHaveText(id === 'deck-count' ? /^\d+\/\d+$/ : /^\d+$/);
  await expect(main.getByTestId('progress-toggle')).toHaveText('수입 트랙');
  await expect(main.getByTestId('btn-drawer-toggle')).toHaveText('게임 기록');

  for (const size of DESKTOP) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      // Between the crest and the two tabs there is nothing but the map.
      const crest = (await page.locator('.steam-crest').boundingBox())!;
      const tabs = (await page.locator('.steam-tabs').boundingBox())!;
      expect(tabs.x - crest.x - crest.width).toBeGreaterThan(size.width * 0.3);
      const covered = await page.evaluate(({ from, to }) => {
        const found: string[] = [];
        for (let x = from; x <= to; x += 12) for (const y of [4, 20, 36, 52]) {
          const hit = document.elementFromPoint(x, y);
          if (!hit?.closest('[data-testid="svg-board"]')) found.push(`${x},${y} ${hit?.outerHTML.slice(0, 80)}`);
        }
        return found;
      }, { from: crest.x + crest.width + 8, to: tabs.x - 8 });
      expect(covered).toEqual([]);
      await expect(page.getByTestId('btn-market-expand')).toBeHidden();
    });
  }

  const gone = [
    'table-turn', 'table-mode', 'discard-count', 'btn-legend', 'btn-open-mat-modal', 'btn-network-overlay', 'btn-toggle-hints',
    'btn-undo', 'btn-redo', 'btn-pause', 'btn-replay-turn', 'market-prices', 'board-zoom-in', 'board-zoom-out', 'board-zoom-reset',
    'turn-playback-bar', 'action-error', 'resource-picker', 'tab-mat', 'player-mat-panel',
  ];
  // The log carries what works on the record of the game, and only the log.
  const inTheLog = ['btn-network-overlay', 'btn-undo', 'btn-redo', 'btn-replay-turn'];
  const absent = async (logOpen = false) => {
    for (const id of gone.filter((one) => !logOpen || !inTheLog.includes(one))) await expect(page.getByTestId(id), id).toHaveCount(0);
    for (const css of ['.steam-command', '.board-zoom', '.card-crest', '.steam-step-bar', '.steam-key']) await expect(page.locator(css), css).toHaveCount(0);
  };
  await absent();
  for (const id of ['turn-order', 'right-industry-dock', 'coal-market', 'iron-market']) await expect(main.getByTestId(id)).not.toContainText(/£\s*\d/);
  await expect(main).not.toContainText('시장 가격표');
  await expect(main.getByTestId('svg-board').getByText('운하 시대')).toHaveCount(0);
  // The rail is six tiles, and nothing on it is written out.
  const rail = page.getByTestId('right-industry-dock');
  await expect(rail.getByTestId(/^dock-industry-/)).toHaveCount(6);
  expect(await rail.innerText()).not.toMatch(/[가-힣A-Za-z]{2}/);
  // Turn order is told by position alone.
  await expect(page.getByTestId('turn-order')).not.toContainText(/순서|[1-4]번/);
  // A merchant's bonus is a picture whose words are in its tooltip.
  const bonuses = page.getByTestId(/^merchant-bonus-/);
  await expect(bonuses).toHaveCount(5);
  for (const bonus of await bonuses.all()) {
    await expect(bonus).toHaveAccessibleName(/[가-힣]/);
    await expect(bonus.locator('text').filter({ hasText: /[가-힣A-Za-z]/ })).toHaveCount(0);
  }

  await test.step('an action asks its questions on the arch and the board only', async () => {
    const step = page.getByTestId('action-step');
    await page.getByTestId('action-scout').click();
    await expect(step).toHaveText('카드 선택 (0/3)');
    await cards(page).first().click();
    await expect(step).toHaveText('카드 선택 (1/3)');
    await absent();
    await page.getByTestId('action-reset').click();
    // A card on its own keeps the seven medallions.
    await cards(page).first().click();
    await expect(page.getByTestId('action-arc').getByTestId(/^action-(build|network|develop|sell|loan|scout|pass)$/)).toHaveCount(7);
    await expect(page.getByTestId('execution-arch')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByTestId('slot-birmingham-0').click();
    await expect(page.getByTestId('action-wizard')).toHaveAttribute('data-view', 'picker');
    await absent();
    await page.keyboard.press('Escape');
  });
  await test.step('the drawer holds the log', async () => {
    await openDrawerTab(page, 'log');
    await expect(page.getByTestId('drawer-title')).toHaveText('게임 기록');
    await expect(page.getByTestId('drawer').getByRole('tab')).toHaveCount(0);
    await absent(true);
    const log = page.getByTestId('action-log');
    for (const id of ['btn-undo', 'btn-redo', 'btn-network-overlay', 'btn-open-in-sandbox', 'btn-export-table']) await expect(log.getByTestId(id)).toBeVisible();
    await expect(log.getByTestId('btn-replay-turn')).toHaveCount(0); // Nobody has moved yet.
    await page.getByTestId('tab-action').click();
  });
  await test.step('the menu has the settings and the way out, and nothing to unfold', async () => {
    await inMenu(page, async (menu) => {
      await expect(menu.getByTestId('menu-volume')).toBeVisible();
      await expect(menu.getByRole('switch')).toHaveCount(5);
      await expect(menu.locator('details')).toHaveCount(0);
      for (const id of [...inTheLog, 'table-mode', 'menu-tools-disclosure', 'btn-toggle-hints', 'menu-fx-toggle', 'btn-export-table', 'btn-open-in-sandbox']) await expect(menu.getByTestId(id), id).toHaveCount(0);
    });
  });
});

for (const locale of ['ko', 'en']) test(`the map opens whole, pans freely and stays clear of the HUD (${locale})`, async ({ page }) => {
  // Names and labels are longest in English.
  if (locale === 'en') await page.getByTestId('nav-lang-toggle').click();
  await startHotseat(page);
  const arch = page.getByTestId('execution-arch');
  const picker = page.getByTestId('action-wizard');
  const board = page.getByTestId('svg-board');
  for (const size of [FULL_HD, ...DESKTOP]) {
    await test.step(`${size.width}x${size.height}`, async () => {
      await page.setViewportSize(size);
      await expectNoSiteHeader(page);
      expect(await board.boundingBox()).toEqual({ x: 0, y: 0, ...size });
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('ambient-canvas')).toBeAttached();
      await expect(page.getByTestId('table-fx-layer')).toBeAttached();
      await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
      await expect(arch).toHaveCount(0);

      // The whole printed map is in view, clear of every floating HUD cluster.
      await expect(board).toHaveAttribute('data-overview', 'true');
      await expect.poll(() => coveredPlaces(page, HUD)).toEqual([]);
      // The southern merchants, bonus and all, keep a little clear of the resting hand.
      expect(await page.evaluate(() => {
        const south = [...document.querySelectorAll('[data-testid^="merchant-"]')].map((one) => one.getBoundingClientRect().bottom);
        return Math.min(...[...document.querySelectorAll('.fan-card')].map((card) => card.getBoundingClientRect().top)) - Math.max(...south);
      }), 'Between the lowest merchant and the hand').toBeGreaterThanOrEqual(8);

      // Dragging the map pans the camera smoothly without moving the page.
      const beforeDrag = await board.getAttribute('viewBox');
      await page.mouse.move(size.width * 0.5, size.height * 0.45);
      await page.mouse.down();
      await page.mouse.move(size.width * 0.5 + 90, size.height * 0.45 + 50, { steps: 6 });
      await page.mouse.up();
      await expect(board).not.toHaveAttribute('viewBox', beforeDrag!);
      await expect(board).toHaveAttribute('data-overview', 'false');
      await page.keyboard.press('0');
      await expect(board).toHaveAttribute('data-overview', 'true');
      await expect(board).toHaveAttribute('viewBox', beforeDrag!);

      await draftAction(page, 'loan');
      await page.mouse.move(size.width / 2, size.height / 2);
      await expect(arch).toBeInViewport({ ratio: 1 });
      // The arch takes the place of the medallions in the corner, beside the hand and not over it.
      const box = (await arch.boundingBox())!;
      const last = (await cards(page).last().boundingBox())!;
      expect(size.width - box.x - box.width).toBeLessThanOrEqual(size.width * 0.02);
      expect(size.height - box.y - box.height).toBeLessThanOrEqual(1);
      expect(box.x).toBeGreaterThanOrEqual(last.x + last.width - 1);
      await expect(picker).toHaveCount(0);
      await page.getByTestId('action-reset').click();
      await expect(arch).toHaveCount(0);

      await page.getByTestId('slot-birmingham-0').click();
      await expect(picker).toHaveAttribute('data-kind', 'build');
      await expect(picker).toHaveAttribute('data-view', 'picker');
      await expect(picker).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('build-industry-cotton')).toBeVisible();
      await page.getByTestId('action-reset').click();
      await expect(picker).toHaveCount(0);
    });
  }

  // The network and coal overlays cycle from the log and with N.
  const netSvg = page.getByTestId('network-overlay');
  await expect(netSvg).toHaveAttribute('data-mode', 'off');
  await useLog(page, 'btn-network-overlay');
  await expect(netSvg).toHaveAttribute('data-mode', 'network');
  await page.keyboard.press('n');
  await expect(netSvg).toHaveAttribute('data-mode', 'coal');
  await page.keyboard.press('n');
  await expect(netSvg).toHaveAttribute('data-mode', 'off');

  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('money-p1')).toHaveText('47');
  await expect(arch).toHaveCount(0);
  // The ledger shows what the loan costs, then the turn banner announces the next player cleanly without overlapping.
  const ledger = page.getByTestId('loan-ledger-overlay');
  const banner = page.getByTestId('cinematic-banner');
  await expect(ledger).toBeVisible();
  await expect(ledger).toHaveAttribute('data-to-level', '-3');
  await expect(banner).toHaveCount(0);
  await expect(ledger).toHaveCount(0);
  await expect(page.getByTestId('turn-player-p2')).toHaveAttribute('aria-current', 'true');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute('data-variant', 'turn');
  await expect(banner).toContainText(locale === 'ko' ? 'James의 차례' : "James's Turn");
  await expect(banner).toHaveCount(0);
});

test('a card dragged from the hand builds, borrows or returns without moving the board', async ({ page }) => {
  await startHotseat(page);
  const ghost = page.getByTestId('drag-card-ghost');
  const zones = page.getByTestId('drag-drop-zones');
  const arch = page.getByTestId('execution-arch');
  const picker = page.getByTestId('action-wizard');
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
    await expect(arch).toHaveCount(0);
    await expect(cards(page)).toHaveCount(8);
    await expect(board).toHaveAttribute('viewBox', camera!);
  });
  await test.step('Escape while holding', async () => {
    await dragCard(page, BIRMINGHAM, await centerOf(page, 'slot-birmingham-0'));
    await page.keyboard.press('Escape');
    await expect(ghost).toHaveCount(0);
    await page.mouse.up();
    await expect(arch).toHaveCount(0);
    await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
  });
  await test.step('the loan medallion', async () => {
    const card = cards(page).first();
    const id = (await card.getAttribute('data-testid'))!;
    await dragCard(page, id, { x: 720, y: 500 });
    await expect(zones).toHaveCount(0);
    const loan = page.locator('.steam-medallion[data-drop-action="loan"]');
    const box = (await loan.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await expect(loan).toHaveAttribute('data-target', 'true');
    await page.mouse.up();
    await expect(zones).toHaveCount(0);
    await expect(arch).toHaveAttribute('data-kind', 'loan');
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('action-confirm')).toBeEnabled();
    await page.getByTestId('action-reset').click();
    await expect(arch).toHaveCount(0);
  });
  await test.step('a building site and opponent turn playback', async () => {
    await dragCard(page, BIRMINGHAM, await centerOf(page, 'slot-birmingham-0'));
    await expect(page.getByTestId('hover-preview')).not.toHaveAttribute('data-slots', '0');
    await expect(ghost).toContainText('버밍엄');
    await expect(zones).toHaveCount(0);
    await page.mouse.move(720, 20, { steps: 5 });
    await saveAuditShot(page, '03g-card-drag-no-bar');
    // Leaning or not, no corner of the held card comes near the edge of the screen.
    for (const [x, y] of [[4, 4], [1436, 4], [4, 700], [1436, 640], [720, 2]] as const) {
      await page.mouse.move(x, y, { steps: 3 });
      const face = await page.locator('.drag-face').evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
      expect(Math.min(face.left, face.top, 1440 - face.right, 900 - face.bottom), `${x},${y}`).toBeGreaterThanOrEqual(6);
    }
    const site = await centerOf(page, 'slot-birmingham-0');
    await page.mouse.move(site.x, site.y, { steps: 8 });
    await saveAuditShot(page, '10-card-drag-drop');
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
    await expect(board).toHaveAttribute('viewBox', camera!);
    await expect(picker).toHaveAttribute('data-kind', 'build');
    await expect(mill).toHaveAttribute('data-mark', 'selected');
    await page.getByTestId('build-industry-cotton').click();
    await expect(mill).toHaveAttribute('data-tile', 'cotton-1');
    await expect(page.getByTestId('money-p1')).toHaveText('5');
    await expect(arch).toHaveCount(0);
    // Completing the turn hands off to James and replays Ada's move with a focus reticle.
    const reticle = page.getByTestId('turn-focus-reticle');
    await expect(reticle).toBeVisible();
    await saveAuditShot(page, '13-turn-playback-overlay');
    await expect(reticle).toHaveCount(0);
    await expect(board).toHaveAttribute('data-overview', 'true');
    // The log shows the move again, and touching the map ends it at once.
    await useLog(page, 'btn-replay-turn');
    await expect(reticle).toBeVisible();
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, -100);
    await expect(reticle).toHaveCount(0, { timeout: 500 });
    await expect(board).toHaveAttribute('data-overview', 'false');
  });
});

test('the plaque of whoever is to act stays on the edge of the table and reaches further in', async ({ page }) => {
  await startHotseat(page);
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const mat = page.getByTestId('physical-mat-modal');
  for (const size of DESKTOP) {
    await page.setViewportSize(size);
    const [active, other] = [await box('turn-player-p1'), await box('turn-player-p2')];
    await expect(page.getByTestId('turn-player-p1')).toHaveAttribute('aria-current', 'true');
    for (const plaque of [active, other]) expect(Math.abs(plaque.x)).toBeLessThanOrEqual(1);
    expect(active.width).toBeGreaterThan(other.width + 8);
    for (const plaque of await page.locator('.steam-plaque-body').all()) await expect(plaque).toHaveCSS('border-left-width', '0px');

    // The tucked hand and the raised one both stand between the towers and the arch.
    for (const raised of [false, true]) {
      if (raised) await page.getByTestId('action-pass').click();
      const tower = await box('iron-market');
      const arc = await box('action-arc');
      const hand = await cards(page).evaluateAll((all) => all.map((card) => card.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
      expect(Math.min(...hand.map(({ left }) => left))).toBeGreaterThanOrEqual(tower.x + tower.width);
      expect(Math.max(...hand.map(({ right }) => right))).toBeLessThanOrEqual(arc.x);
    }
    await page.getByTestId('action-reset').click();
  }
  await page.setViewportSize(DESKTOP[0]!);
  await page.getByTestId('turn-player-p1').click();
  await expect(mat).toBeVisible();
  // Behind the open mat the table's own plaques give way to the mat's.
  await expect(page.getByTestId('turn-order')).toBeHidden();
  const [open, closed] = [await box('fullmat-tab-p1'), await box('fullmat-tab-p2')];
  for (const seat of [open, closed]) expect(Math.abs(seat.x)).toBeLessThanOrEqual(1);
  expect(open.width).toBeGreaterThan(closed.width + 8);
});

test('a resting pointer brings up the hover card, and anything else puts it away', async ({ page }) => {
  const card = page.getByTestId('steam-hover-card');
  for (const locale of ['ko', 'en'] as const) {
    if (locale === 'en') {
      await page.getByTestId('btn-game-menu').click();
      await page.getByTestId('btn-leave-table').click();
      await page.getByTestId('nav-lang-toggle').click();
    }
    await startHotseat(page);
    const foreign = locale === 'ko' ? /[A-Za-z]/ : /[가-힣]/;
    await page.mouse.move(700, 60);
    for (const id of ['coal-market', 'iron-market', 'slot-birmingham-0', 'merchant-bonus-oxford', 'turn-player-p2']) {
      await page.getByTestId(id).hover();
      await expect(card, id).toBeVisible();
      expect((await card.innerText()).replace(/Ada|James/gi, ''), id).not.toMatch(foreign);
      const box = (await card.boundingBox())!;
      const source = (await page.getByTestId(id).boundingBox())!;
      const [across, down] = [
        Math.min(box.x + box.width, source.x + source.width) - Math.max(box.x, source.x),
        Math.min(box.y + box.height, source.y + source.height) - Math.max(box.y, source.y),
      ];
      expect(Math.min(across, down), `${id} is covered by its own card`).toBeLessThanOrEqual(0);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(DESKTOP[0]!.width);
      expect(box.y + box.height).toBeLessThanOrEqual(DESKTOP[0]!.height);
      await page.mouse.move(700, 60);
      await expect(card).toHaveCount(0, { timeout: 500 });
    }
    // Zooming, and pressing to pan, put it away at once. Nothing comes back until the pointer moves again.
    const town = await centerOf(page, 'slot-birmingham-0');
    const dismissals = [() => page.mouse.wheel(0, -100), () => page.keyboard.press('0'), () => page.mouse.down()];
    for (const dismiss of dismissals) {
      await page.mouse.move(town.x + 60, town.y + 60);
      await page.mouse.move(town.x, town.y, { steps: 3 });
      await expect(card).toBeVisible();
      await dismiss();
      await expect(card).toHaveCount(0, { timeout: 200 });
      await page.waitForTimeout(500);
      await expect(card).toHaveCount(0);
      if (dismiss === dismissals[0]) await page.keyboard.press('0');
      await expect(page.getByTestId('svg-board')).toHaveAttribute('data-overview', 'true');
    }
    await page.mouse.move(700, 60);
    await page.mouse.up();
  }
});

test('a city with four industries lays its cards out two by two around it', async ({ page }) => {
  await startHotseat(page);
  for (const size of DESKTOP) {
    await page.setViewportSize(size);
    await page.getByTestId('slot-derby-0').click();
    const picker = page.getByTestId('action-wizard');
    await expect(picker).toHaveAttribute('data-view', 'picker');
    const offers = picker.getByTestId(/^build-card-/);
    await expect(offers).toHaveCount(4);
    const boxes = await offers.evaluateAll((all) => all.map((offer) => {
      const { x, y, right, bottom } = offer.getBoundingClientRect();
      return { side: offer.getAttribute('data-side'), x, y, right, bottom };
    }));
    const [left, right] = ['left', 'right'].map((side) => boxes.filter((box) => box.side === side));
    expect(left).toHaveLength(2);
    expect(right).toHaveLength(2);
    for (const row of [0, 1]) expect(Math.abs(left![row]!.y - right![row]!.y)).toBeLessThanOrEqual(1);
    const city = (await picker.locator('.steam-picker-city').boundingBox())!;
    for (const box of left!) expect(box.right).toBeLessThanOrEqual(city.x);
    for (const box of right!) expect(box.x).toBeGreaterThanOrEqual(city.x + city.width);
    for (const box of boxes) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(size.height);
    }
    if (size === DESKTOP[0]) await saveAuditShot(page, '03j-build-two-by-two-ko');
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
  }
  await page.getByTestId('slot-derby-0').click();
  await page.getByTestId('build-industry-brewery').click();
  await expect(page.getByTestId('slot-derby-0')).toHaveAttribute('data-tile', 'brewery-1');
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
  await expect(page.getByTestId('execution-arch')).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('btn-menu-resume')).toBeFocused();
  await expect(page.getByTestId('btn-leave-table')).toBeInViewport({ ratio: 0.99 });
  await page.mouse.move(0, 0);
  await saveAuditShot(page, '11-game-menu-overlay');
  for (const size of [DESKTOP[1]!, DESKTOP[0]!]) {
    await page.setViewportSize(size);
    await expect(page.getByTestId('btn-leave-table')).toBeInViewport({ ratio: 1 });
    expect(await menu.evaluate((el) => Math.max(...[el, ...el.querySelectorAll('*')].map((part) =>
      getComputedStyle(part).overflowY === 'visible' ? 0 : part.scrollHeight - part.clientHeight))), `Scrolling at ${size.width}x${size.height}`).toBeLessThanOrEqual(1);
  }

  for (const id of ['menu-music-toggle', 'nav-sound-toggle', 'menu-ambient-toggle', 'menu-camera-toggle', 'btn-toggle-curtain']) {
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
  // A phone has no room for the towers, so a tap on the pill brings them out.
  const market = page.getByTestId('btn-market-expand');
  await expect(market).toHaveAttribute('aria-expanded', 'false');
  await market.click();
  await expect(market).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('coal-market')).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByTestId('iron-market')).toBeInViewport({ ratio: 0.99 });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await saveAuditShot(page, '12-mobile-market-390x844');
  await market.click();
  await expect(market).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('slot-birmingham-0').click();
  await expect(page.getByTestId('action-wizard')).toBeInViewport({ ratio: 0.99 });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await saveAuditShot(page, '12-mobile-build-390x844');
  await page.getByTestId('action-reset').click();
  await draftAction(page, 'loan');
  await page.getByTestId('action-confirm').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('action-confirm')).toBeInViewport({ ratio: 0.99 });
  await saveAuditShot(page, '12-mobile-confirm-390x844');
  await page.getByTestId('action-confirm').click();
  await expect(page.getByTestId('money-p1')).toHaveText('47');
});

test('towns with three industries stand one over two, on the map and in the picker', async ({ page }) => {
  await startHotseat(page);
  // With a wild card and money enough, every site can be built on.
  await openInSandbox(page);
  await page.getByTestId('sandbox-hand').locator('summary').click();
  await page.getByTestId('sandbox-add-card').selectOption({ label: '만능 지역' });
  await page.getByTestId('sandbox-money').fill('90');
  await page.getByTestId('sandbox-money').press('Enter');
  await expect(page.getByTestId('money-p1')).toHaveText('90');
  await closeDrawer(page);
  const picker = page.getByTestId('action-wizard');
  const middles = (css: string) => page.locator(css).evaluateAll((all) => all.map((one) => {
    const { x, y, width, height } = one.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  }));
  /** The top one stands over the middle of the other two, which are level, as far below it as they are apart. */
  const oneOverTwo = (all: { x: number; y: number }[]) => {
    const [top, a, b] = [...all].sort((p, q) => p.y - q.y);
    return all.length === 3 && Math.abs(top!.x - (a!.x + b!.x) / 2) <= 1 && Math.abs(a!.y - b!.y) <= 1 &&
      Math.abs(a!.y - top!.y - Math.abs(a!.x - b!.x)) <= 1.5;
  };
  for (const size of [DESKTOP[0]!, MOBILE]) {
    await page.setViewportSize(size);
    for (const town of ['belper', 'derby', 'stoke-on-trent', 'coalbrookdale', 'coventry']) await test.step(`${town} at ${size.width}`, async () => {
      const onMap = await middles(`[data-testid^="slot-${town}-"] > g:first-of-type`);
      expect(oneOverTwo(onMap)).toBe(true);
      // The lower left one is where a wrong order would show.
      const chosen = onMap.reduce((best, { x, y }, i) => (x - y < onMap[best]!.x - onMap[best]!.y ? i : best), 0);
      await page.getByTestId(`slot-${town}-${chosen}`).dispatchEvent('click');
      await expect(picker).toHaveAttribute('data-view', 'picker');
      await expect(picker.locator('.steam-picker-socket[data-current="true"]')).toHaveAttribute('data-slot', String(chosen));
      const upClose = await middles('.steam-picker-socket');
      expect(oneOverTwo(upClose)).toBe(true);
      // The same socket is lowest and leftmost in both.
      const order = (all: typeof onMap) => all.map(({ x, y }, i) => ({ i, key: Math.round(y / 8) * 1000 + x })).sort((a, b) => a.key - b.key).map(({ i }) => i);
      expect(order(upClose)).toEqual(order(onMap));
      await page.getByTestId('action-reset').click();
      await expect(picker).toHaveCount(0);
    });
  }
});

test('on phones of every width the plaques lie flush with the edge', async ({ page }) => {
  await openLocalModal(page);
  await page.getByTestId('hotseat-count-4').click();
  await page.getByTestId('hotseat-seed').fill('canal-6');
  await page.getByTestId('hotseat-curtain-toggle').setChecked(false);
  await page.getByTestId('btn-start-hotseat').click();
  await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'hotseat');
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const active = page.locator('[data-testid^="turn-player-"][aria-current="true"]');
    await expect.poll(async () => Math.abs((await active.boundingBox())!.x), `${width}`).toBeLessThanOrEqual(1);
    await expect(page.getByTestId(/^turn-player-/)).toHaveCount(4);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  }
});

test('the market shelf on a phone closes on a press beside it, which does nothing else', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await startHotseat(page);
  const market = page.getByTestId('btn-market-expand');
  const close = { outside: () => page.mouse.click(195, 330), Escape: () => page.keyboard.press('Escape') };
  for (const [way, dismiss] of Object.entries(close)) await test.step(way, async () => {
    await market.click();
    await expect(market).toHaveAttribute('aria-expanded', 'true');
    await dismiss();
    await expect(market).toHaveAttribute('aria-expanded', 'false');
    await expect(market).toBeFocused();
    await expect(page.getByTestId('action-wizard')).toHaveCount(0);
    await expect(page.getByTestId('execution-arch')).toHaveCount(0);
    await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
  });
});

/** Every box the browser or a stylesheet draws around something on the map, and how many of the map's own rings are lit. */
const focusMarks = (page: Page) => page.evaluate(() => {
  const stage = document.querySelector<HTMLElement>('.board-stage')!;
  const boxes = [stage, ...stage.querySelectorAll('*')].flatMap((el) => {
    const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(el);
    return (outlineStyle !== 'none' && outlineWidth !== '0px') || boxShadow !== 'none' ? [el.outerHTML.slice(0, 80)] : [];
  });
  const lit = [...stage.querySelectorAll('.kbd-ring, .board-nav-cue')].filter((ring) => getComputedStyle(ring).opacity !== '0');
  return { boxes, rings: lit.filter((ring) => ring.matches('.kbd-ring')).length, cue: lit.filter((ring) => ring.matches('.board-nav-cue')).length };
});

test('the pointer never leaves a frame on the map, and the keyboard draws one in the shape of the thing', async ({ page }) => {
  await startHotseat(page);
  const board = page.getByTestId('svg-board');
  const clean = async (after: string) => expect(await focusMarks(page), after).toEqual({ boxes: [], rings: 0, cue: 0 });
  const focused = () => page.evaluate(() => document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? '');
  const pressRoad = async (id: string) => {
    const at = await page.getByTestId(id).evaluate((road) => {
      const path = road.querySelector('path')!;
      const { x, y } = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
    await page.mouse.click(at.x, at.y);
  };
  await clean('at rest');
  await page.mouse.move(700, 400);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, i < 3 ? -120 : 120);
    await clean('while the wheel turns');
  }
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) {
    await page.mouse.move(700 + i * 24, 400 + i * 12);
    await clean('while the map is pulled');
  }
  await page.mouse.up();
  await clean('once it is let go');
  await page.keyboard.press('0');
  await expect(board).toHaveAttribute('data-overview', 'true');

  await test.step('roads, sites and merchants under the pointer', async () => {
    // From Birmingham a canal can be dug. The far north is out of reach.
    for (const id of ['link-birmingham-dudley', 'link-birmingham-oxford', 'link-belper-leek']) {
      await pressRoad(id);
      await clean(id);
      await page.keyboard.press('Escape');
      await page.mouse.move(700, 60);
      if (await page.getByTestId('game-menu-modal').count()) await closeGameMenu(page);
    }
    for (const id of ['slot-birmingham-0', 'merchant-oxford-0']) {
      await page.getByTestId(id).click();
      await clean(id);
      await page.keyboard.press('Escape');
      if (await page.getByTestId('game-menu-modal').count()) await closeGameMenu(page);
    }
  });
  await test.step('the ends of the zoom, in every corner', async () => {
    for (const [zoom, turns] of [['far', 14], ['near', -22]] as const) {
      await page.mouse.move(720, 420);
      for (let i = 0; i < Math.abs(turns); i++) await page.mouse.wheel(0, Math.sign(turns) * 240);
      for (const [corner, dx, dy] of [['nw', 1, 1], ['se', -1, -1]] as const) {
        for (let i = 0; i < 5; i++) {
          await page.mouse.move(720 - dx * 300, 420 - dy * 200);
          await page.mouse.down();
          await page.mouse.move(720 + dx * 300, 420 + dy * 200, { steps: 3 });
          await page.mouse.up();
        }
        await clean(`${zoom} ${corner}`);
        await saveAuditShot(page, `20-corner-${zoom}-${corner}`);
      }
    }
    await page.mouse.move(700, 60);
    await page.keyboard.press('0');
    await expect(board).toHaveAttribute('data-overview', 'true');
  });
  await test.step('Tab', async () => {
    await page.locator('.board-stage').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await focusMarks(page)).toEqual({ boxes: [], rings: 0, cue: 1 });
    await page.getByTestId('action-network').click();
    await page.locator('.board-stage').focus();
    const seen = new Set<string>();
    for (let i = 0; i < 60 && !seen.has('link'); i++) {
      await page.keyboard.press('Tab');
      const id = await focused();
      if (!/^(slot|link|merchant)-/.test(id)) continue;
      seen.add(id.split('-')[0]!);
      expect(await focusMarks(page), id).toEqual({ boxes: [], rings: 1, cue: 0 });
    }
    expect([...seen]).toContain('link');
    await saveAuditShot(page, '20-keyboard-ring-road');
    // The next press of the pointer puts it out.
    await page.mouse.move(700, 400);
    await page.mouse.down();
    await clean('a press after the keyboard');
    await page.mouse.up();
  });
});

test('a lifted card covers none of the names beside it', async ({ page }) => {
  await startHotseat(page);
  /** How far the card at `index` lies over the ribbon or the medallions of each other one, and whose name the screen shows there. */
  const covered = (index: number) => cards(page).evaluateAll((all, index) => {
    const lifted = all[index]!.getBoundingClientRect();
    return all.flatMap((card, i) => {
      if (i === index) return [];
      const label = card.querySelector('.card-banner, .card-medallions')!.getBoundingClientRect();
      const own = card.getBoundingClientRect();
      const next = i + 1 < all.length ? all[i + 1]!.getBoundingClientRect().left : Infinity;
      // What a resting hand shows of the label. On the left it was covered from the start by the card after it.
      const right = Math.min(label.right, next, own.right);
      const over = Math.min(lifted.right, right) - Math.max(lifted.left, label.left);
      const seen = document.elementFromPoint((label.left + right) / 2, label.top + label.height / 2)?.closest('[data-testid^="card-"]');
      return over > 1.5 || seen !== card ? [`${card.getAttribute('aria-label')} by ${Math.round(over)}px`] : [];
    });
  }, index);
  const still = () => cards(page).evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().x)));
  for (const size of [FULL_HD, ...DESKTOP]) {
    await page.setViewportSize(size);
    await page.mouse.move(size.width / 2, 200);
    await page.getByTestId('action-pass').click();
    await page.mouse.move(size.width / 2, 200);
    await page.waitForTimeout(300);
    const rest = await still();
    for (const index of [0, 3, 6, 7]) {
      // Taken by its name, as a player would, and not by the middle that its neighbor covers.
      const card = cards(page).nth(index);
      await card.hover({ position: { x: 24, y: 24 } });
      await expect(card).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => covered(index), `${index} at ${size.width}`).toEqual([]);
      if (index === 7) expect(await still()).toEqual(rest);
      // The pointer still holds the card it lifted.
      await page.waitForTimeout(250);
      expect(await card.evaluate((el) => el.matches(':hover'))).toBe(true);
    }
    await expect(page.getByTestId('reading-card')).toHaveCount(0);
    await page.mouse.move(size.width / 2, 200);
    await expect.poll(still).toEqual(rest);
    await page.getByTestId('action-reset').click();
  }
  await test.step('by keyboard, with a ring that a chosen card keeps', async () => {
    await cards(page).nth(3).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect.poll(() => covered(3)).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(cards(page).nth(3)).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page).nth(3).locator('.card-frame')).toHaveCSS('outline-style', 'solid');
  });
});

test('no number at the table is set smaller than eleven pixels on a small laptop', async ({ page }) => {
  await page.setViewportSize(DESKTOP[1]!);
  await startHotseat(page);
  const small = await page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.querySelector('[data-testid="page-play"]')!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      const parent = walker.currentNode.parentElement!;
      // The map itself is read by zooming in.
      if (!/\d/.test(text) || parent.closest('[data-testid="svg-board"], .sr-only, title') || !parent.getClientRects().length) continue;
      const scale = parent instanceof SVGGraphicsElement ? parent.getScreenCTM()!.a : 1;
      const size = parseFloat(getComputedStyle(parent).fontSize) * scale;
      if (size < 10.95) found.add(`${parent.closest('[class]')?.getAttribute('class')} "${text}" ${size.toFixed(1)}px`);
    }
    return [...found];
  });
  expect(small).toEqual([]);
  // Each level numeral stands clear of the tile below it.
  const gaps = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.steam-rail-tile')];
    return tiles.slice(1).map((tile, i) =>
      tile.querySelector('.steam-tile')!.getBoundingClientRect().top - tiles[i]!.querySelector('.steam-level')!.getBoundingClientRect().bottom);
  });
  expect(gaps.length).toBeGreaterThan(0);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1);
});

test('a played card flies from where it lay to the pile beside the deck', async ({ page }) => {
  await startHotseat(page);
  const pile = await page.locator('[data-fx-anchor="discard"]').boundingBox();
  const deck = (await page.getByTestId('deck-count').boundingBox())!;
  expect(pile).toMatchObject({ width: 8, height: 8 });
  expect(pile!.x + pile!.width).toBeLessThanOrEqual(deck.x);
  await draftAction(page, 'loan');
  const from = (await cards(page).first().boundingBox())!;
  const flight = page.locator('[data-fx="card-fly"][data-to="discard"]');
  await page.getByTestId('action-confirm').click();
  await expect(flight).toHaveCount(1);
  const path = await flight.evaluate((el) => {
    const read = (name: string) => parseFloat(getComputedStyle(el).getPropertyValue(name));
    const [x, y] = [parseFloat(el.style.left), parseFloat(el.style.top)];
    return { x, y, toX: x + read('--fx-dx'), toY: y + read('--fx-dy'), lasts: getComputedStyle(el.querySelector('.fx-flight')!).animationDuration, side: el.querySelector('.fx-card')!.getAttribute('data-side') };
  });
  expect(path).toMatchObject({ lasts: '0.32s', side: 'face' });
  expect(path.x).toBeGreaterThanOrEqual(from.x - 40);
  expect(path.x).toBeLessThanOrEqual(from.x + from.width + 40);
  expect(path.y).toBeGreaterThan(450);
  expect(Math.abs(path.toX - pile!.x - 4)).toBeLessThanOrEqual(2);
  expect(Math.abs(path.toY - pile!.y - 4)).toBeLessThanOrEqual(2);
  await expect(flight).toHaveCount(0);
});

test('on a phone a finger resting on a card reads it, and playing it is still a tap', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await startHotseat(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: /Start|Move/.test(type) ? [{ x, y }] : [] });
  const card = cards(page).nth(3);
  const box = (await card.boundingBox())!;
  const [x, y] = [box.x + 16, box.y + 16];
  const reading = page.getByTestId('reading-card');
  const endings = {
    'letting go': () => touch('touchEnd'),
    moving: async () => { await touch('touchMove', x + 3, y - 14); await expect(reading).toHaveCount(0); await touch('touchCancel'); },
    cancelling: () => touch('touchCancel'),
  };
  for (const [how, end] of Object.entries(endings)) await test.step(how, async () => {
    await touch('touchStart', x, y);
    await expect(reading).toBeVisible();
    await expect(reading).toContainText((await card.getAttribute('aria-label'))!);
    expect((await reading.locator('.card-frame').boundingBox())!.width).toBeGreaterThanOrEqual(112);
    await expect(reading).toBeInViewport({ ratio: 0.99 });
    if (how === 'letting go') await saveAuditShot(page, '12-mobile-card-reading-390x844');
    await end();
    await expect(reading).toHaveCount(0);
    await page.waitForTimeout(100);
    await expect(card).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('drag-card-ghost')).toHaveCount(0);
  });
  await touch('touchStart', x, y);
  await touch('touchEnd');
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(reading).toHaveCount(0);
});

test('selecting a location card for build keeps other cities locked and rejects unbuildable cards', async ({ page }) => {
  await startHotseat(page);
  const board = page.getByTestId('svg-board');
  const picker = page.getByTestId('action-wizard');
  const birmCard = page.getByTestId(BIRMINGHAM);

  // Pick another location card in Ada's hand to find a second city that is legal with a different card.
  const otherLocId = await page.locator('[data-testid^="card-location-"]').evaluateAll((els, birm) =>
    els.map((el) => el.getAttribute('data-testid')!).find((id) => id !== birm) ?? null, BIRMINGHAM);
  expect(otherLocId).not.toBeNull();
  const otherCity = otherLocId!.replace(/^card-location-/, '').replace(/-\d+$/, '');

  // Select Birmingham card, then press Build: ONLY Birmingham slots may light up.
  await birmCard.click();
  await expect(birmCard).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('action-build').click();
  const litAfterBuild = await board.locator('[data-testid^="slot-"][data-mark]').evaluateAll((els) =>
    els.map((el) => ({ id: el.getAttribute('data-testid'), mark: el.getAttribute('data-mark') })));
  expect(litAfterBuild.length).toBeGreaterThan(0);
  for (const s of litAfterBuild) {
    expect(s.id, `unexpected mark on ${s.id}`).toMatch(/^slot-birmingham-/);
    expect(s.mark).toBe('build');
  }

  // Clicking a slot in another city (even one legal with another card in hand) must NOT switch cards or open its picker.
  await page.getByTestId(`slot-${otherCity}-0`).click({ force: true });
  await expect(picker).toHaveCount(0);
  await expect(birmCard).toHaveAttribute('aria-pressed', 'true');

  // Opening Birmingham's picker keeps other cities unlit (no `|| build` leak).
  await page.getByTestId('slot-birmingham-0').click();
  await expect(picker).toHaveAttribute('data-kind', 'build');
  const litWithPicker = await board.locator('[data-testid^="slot-"][data-mark]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-testid')!));
  for (const id of litWithPicker) expect(id).toMatch(/^slot-birmingham-/);
  await page.getByTestId('action-reset').click();

  // In sandbox, place one of Ada's tiles in Birmingham (Canal Era 1-tile-per-city limit):
  // Birmingham card can now build nowhere while other cards in Ada's hand can still build elsewhere.
  // Selecting Birmingham and pressing Build must keep Birmingham selected, show a toast, and light NO other city.
  await openInSandbox(page);
  await openDrawerTab(page, 'sandbox');
  await placeTile(page, 'birmingham:0', 'cotton', 'p1', 2);
  await closeDrawer(page);
  await birmCard.click();
  await expect(birmCard).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('action-build').click();
  await expect(birmCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('toast')).toContainText('선택한 카드로 건설할 수 있는 곳이 없습니다');
  await expect(page.getByTestId('execution-arch')).toHaveCount(0);
  await expect(board.locator('[data-testid^="slot-"][data-mark="build"]')).toHaveCount(0);

  // Verify board-first build (no card locked) still works seamlessly on a fresh hotseat game.
  await openHub(page, errors);
  await startHotseat(page);
  await page.getByTestId(`slot-${otherCity}-0`).click();
  await expect(picker).toHaveAttribute('data-kind', 'build');
  await page.getByTestId('action-reset').click();
});


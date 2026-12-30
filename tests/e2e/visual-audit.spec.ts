import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { exportJson, finishGame, importFromHub, placeLink, placeTile } from './sandbox.js';
import {
  buildLink, cards, closeDrawer, closeGameMenu, draftAction, expectSilentBoard, horizontalOverflow, openAuthModal, openDrawerTab,
  openGameMenu, openHub, openInSandbox, openLocalModal, openOnlineModal, openSandboxModal, saveAuditShot, startHotseat, useLog,
} from './table.js';

/** The same mid-game position in every picture: both players' tiles, flipped ones, and canals across the map. */
async function populate(page: Page) {
  await placeTile(page, 'dudley:0', 'coal', 'p1');
  await placeTile(page, 'birmingham:0', 'cotton', 'p1');
  await page.getByTestId('sandbox-flip-tile').click();
  await placeTile(page, 'birmingham:2', 'iron', 'p2', 3);
  await placeTile(page, 'coalbrookdale:1', 'iron', 'p1');
  await placeTile(page, 'coventry:0', 'pottery', 'p2', 3);
  await page.getByTestId('sandbox-flip-tile').click();
  await placeTile(page, 'worcester:0', 'cotton', 'p2', 3);
  await placeTile(page, 'burton-on-trent:1', 'brewery', 'p2');
  await placeTile(page, 'cannock:1', 'coal', 'p2');
  await placeTile(page, 'stafford:0', 'brewery', 'p1');
  await placeTile(page, 'tamworth:0', 'cotton', 'p1');
  await placeTile(page, 'wolverhampton:0', 'manufacturer', 'p1', 3);
  await page.getByTestId('sandbox-flip-tile').click();
  await placeTile(page, 'stoke-on-trent:1', 'pottery', 'p1', 1);
  await placeLink(page, 'birmingham-dudley', 'p1');
  await placeLink(page, 'birmingham-oxford', 'p1');
  await placeLink(page, 'birmingham-coventry', 'p2');
  await placeLink(page, 'birmingham-tamworth', 'p1');
  await placeLink(page, 'burton-on-trent-tamworth', 'p2');
  await placeLink(page, 'cannock-stafford', 'p1');
  await placeLink(page, 'cannock-walsall', 'p2');
  await placeLink(page, 'coalbrookdale-wolverhampton', 'p1');
  await placeLink(page, 'kidderminster-worcester', 'p2');
  await placeLink(page, 'gloucester-worcester', 'p2');
}

const switchTable = async (page: Page, ...settings: string[]) => {
  await openGameMenu(page);
  for (const id of settings) await page.getByTestId(id).click();
  await closeGameMenu(page);
};

/** Lightness (CIE L*, D65) of a part of the screen: the tenth, middle and ninetieth percentile. */
async function lightness(page: Page, [x0, y0, x1, y1]: number[]) {
  const png = await page.screenshot({ animations: 'disabled', scale: 'css' });
  return page.evaluate(async ({ data, part }) => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(picture, 0, 0);
    const [left, top, right, bottom] = part.map((at, i) => Math.round(at! * (i % 2 ? picture.height : picture.width)));
    const { data: pixels } = context.getImageData(left!, top!, right! - left!, bottom! - top!);
    const linear = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    const values = new Float32Array(pixels.length / 4);
    for (let i = 0; i < values.length; i++) {
      const y = 0.2126729 * linear[pixels[i * 4]!]! + 0.7151522 * linear[pixels[i * 4 + 1]!]! + 0.072175 * linear[pixels[i * 4 + 2]!]!;
      values[i] = y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : y * 24389 / 27;
    }
    values.sort();
    return [0.1, 0.5, 0.9].map((p) => Math.round(values[Math.floor(p * (values.length - 1))]! * 10) / 10);
  }, { data: png.toString('base64'), part: [x0!, y0!, x1!, y1!] });
}
const COUNTRY = [0.32, 0.14, 0.72, 0.79];
const CLOUD = [0.105, 0.51, 0.19, 0.69];

/** How much of each card shows at rest, and how far the raised group and the card under the pointer come up. */
const REST = { least: 0.18, most: 0.25 };
async function handPose(page: Page) {
  const { height } = page.viewportSize()!;
  return cards(page).evaluateAll((all, height) => all.map((card) => {
    const { top } = card.getBoundingClientRect();
    return { shown: height - top, ratio: (height - top) / (card as HTMLElement).offsetHeight };
  }), height);
}

const captureTo = (page: Page, errors: string[]) => {
  return (name: string, view: 'hub' | 'sandbox' | 'replay', { theme = 'night', lang = 'ko', raised = false } = {}) =>
    test.step(name, async () => {
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (view !== 'hub') await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', view);
      await page.mouse.move(0, 0);
      if (view !== 'hub') {
        const clipped = await page.getByTestId('turn-order').locator('dt, dd').evaluateAll((fields) =>
          fields.filter((field) => field.scrollWidth > field.clientWidth ||
            field.clientHeight > Math.ceil(parseFloat(getComputedStyle(field).lineHeight)))
            .map((field) => field.textContent));
        expect.soft(clipped, 'Truncated or wrapped player statistics').toEqual([]);
        await expect(cards(page)).toHaveCount(8);
        // A resting hand shows its names and the top of the paintings, and no more.
        if (!raised) await expect.poll(async () => (await handPose(page)).every(({ ratio }) => ratio > REST.least && ratio < REST.most)).toBe(true);
      }
      // The hub has a game illustration. The interactive map exists only at the table.
      const svg = view === 'hub'
        ? page.getByTestId(/^game-card-/).first().locator('svg')
        : page.getByTestId('svg-board');
      await expect(svg).toBeVisible();
      const box = await svg.boundingBox();
      expect(box?.width).toBeGreaterThan(0);
      expect(box?.height).toBeGreaterThan(0);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(2);
      await saveAuditShot(page, name);
      expect(errors).toEqual([]);
    });
};

test('audit the bilingual hub, populated board and compact table', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);

  const capture = captureTo(page, errors);
  await openOnlineModal(page);
  await expect(page.getByTestId('live-rooms')).not.toContainText('불러오는 중');
  await page.keyboard.press('Escape');
  await capture('01-hub-night-ko', 'hub');
  await page.getByTestId('nav-theme-toggle').click();
  await capture('02-hub-day-ko', 'hub', { theme: 'day' });
  await page.getByTestId('nav-lang-toggle').click();
  await capture('02b-hub-day-en', 'hub', { theme: 'day', lang: 'en' });
  await page.getByTestId('nav-lang-toggle').click();
  await page.getByTestId('nav-theme-toggle').click();

  // Branch a fixed deal so the cards, first player and merchants stay reproducible.
  await startHotseat(page);
  await openInSandbox(page);
  await populate(page);
  await closeDrawer(page);
  // The table opens on the whole map, with nothing on it but the board.
  const board = page.getByTestId('svg-board');
  await expect(board).toHaveAttribute('data-overview', 'true');
  await expectSilentBoard(page);
  await capture('03-board-night-ko', 'sandbox');
  await switchTable(page, 'nav-theme-toggle');
  await capture('04-board-day-ko', 'sandbox', { theme: 'day' });
  await switchTable(page, 'nav-lang-toggle');
  await capture('04b-board-day-en', 'sandbox', { theme: 'day', lang: 'en' });
  await switchTable(page, 'nav-theme-toggle', 'nav-lang-toggle');
  await page.getByTestId('slot-birmingham-0').hover();
  await expect(page.getByTestId('steam-hover-card')).toBeVisible();
  await saveAuditShot(page, '03h-hover-card-ko');
  await page.mouse.move(0, 0);
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  await expect(board).toHaveAttribute('data-overview', 'false');
  await expect.poll(() => board.evaluate((svg: SVGSVGElement) => svg.style.transform)).toBe('');
  await capture('03b-closer-night-ko', 'sandbox');
  await page.keyboard.press('0');
  await expect(board).toHaveAttribute('data-overview', 'true');
  await useLog(page, 'btn-network-overlay');
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'network');
  await capture('03c-network-night', 'sandbox');
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'off');
  // An action that wants a card brings the whole hand up.
  await page.getByTestId('action-pass').click();
  await expect.poll(async () => Math.min(...(await handPose(page)).map(({ shown }) => shown))).toBeGreaterThanOrEqual(130);
  expect(Math.max(...(await handPose(page)).map(({ shown }) => shown))).toBeLessThanOrEqual(150);
  await capture('03f-cards-raised-ko', 'sandbox', { raised: true });
  // The one under the pointer, or in focus, is seen whole.
  await cards(page).nth(3).hover({ position: { x: 24, y: 24 } });
  await expect(cards(page).nth(3)).toBeInViewport({ ratio: 0.99 });
  await saveAuditShot(page, '03k-card-lifted-ko');
  await page.mouse.move(0, 0);
  await page.getByTestId('action-reset').click();
  // Capture Steam centered Build Industry Selection Overlay and Income Track panel.
  await page.getByTestId('action-build').click();
  await page.getByTestId('slot-kidderminster-0').click();
  await expect(page.getByTestId('action-wizard')).toHaveAttribute('data-view', 'picker');
  await capture('03d-steam-build-picker', 'sandbox');
  await page.getByTestId('action-reset').click();
  await page.getByTestId('progress-toggle').click();
  await expect(page.getByTestId('progress-track')).toHaveAttribute('data-expanded', 'true');
  await capture('03e-income-track-panel', 'sandbox');
  await page.keyboard.press('Escape');
  await page.getByTestId('action-network').click();
  await expect(page.locator('[data-mark="link"]').first()).toBeAttached();
  await capture('03m-network-choices-ko', 'sandbox', { raised: true });
  await page.getByTestId('action-reset').click();
  await draftAction(page, 'loan');
  await capture('03l-loan-draft-ko', 'sandbox');
  await page.getByTestId('action-reset').click();
  await openDrawerTab(page, 'log');
  await expect(page.getByTestId('action-log')).toBeVisible();
  await capture('05-log-drawer-night', 'sandbox');
  await page.getByTestId('btn-drawer-toggle').click();
  await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
  await page.getByTestId('btn-open-mat').click();
  await expect(page.getByTestId('physical-mat-modal')).toBeVisible();
  await page.getByTestId('btn-close-mat-modal').click();
  await expect(page.getByTestId('physical-mat-modal')).toBeHidden();
  await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'false');
  // Verify card hover illuminates legal build targets on the SVG board
  await cards(page).first().hover();
  await expect(page.getByTestId('hover-preview')).toBeVisible();
  await page.mouse.move(0, 0);

});

test('audit the rail era, the loan ledger, a replay and its branch', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  const capture = captureTo(page, errors);
  await startHotseat(page);
  await openInSandbox(page);
  await populate(page);
  await page.getByTestId('sandbox-rail-jump').click();
  await expect(page.getByTestId('board-era')).toHaveAttribute('data-era', 'rail');
  await placeLink(page, 'birmingham-coventry', 'p2');
  await placeLink(page, 'cannock-walsall', 'p2');
  await placeLink(page, 'walsall-wolverhampton', 'p1');
  await placeLink(page, 'kidderminster-worcester', 'p2');
  await page.getByTestId('sandbox-rail-jump').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('sandbox-editor-panel')).toBeVisible();
  await capture('06-sandbox-rail-era', 'sandbox');

  await closeDrawer(page);
  await buildLink(page, 'birmingham-dudley', 'p1');
  let lent = false;
  for (const kind of ['loan', 'pass', 'loan'] as const) {
    await draftAction(page, kind);
    await page.getByTestId('action-confirm').click();
    const ledger = page.getByTestId('loan-ledger-overlay');
    if (kind === 'loan' && !lent) {
      lent = true;
      await expect(ledger).toBeVisible();
      await page.waitForTimeout(1200); // The portrait has reached its new level.
      await saveAuditShot(page, '03i-loan-ledger-ko', { moving: true });
    }
    await expect(ledger).toHaveCount(0);
  }
  const history = await exportJson(page, 'sandbox');
  await importFromHub(page, history, 'replay');
  await page.getByTestId('toast').click();
  await page.getByTestId('replay-range').fill('2');
  await expect(page.getByTestId('replay-step')).toHaveText('2 / 4 단계');
  await expect(page.getByTestId('replay-scrubber')).toBeVisible();
  // The row of controls stands over the resting hand and touches neither it nor the drawer.
  const row = (await page.getByTestId('replay-scrubber').boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual((await cards(page).first().boundingBox())!.y);
  expect(row.x + row.width).toBeLessThanOrEqual((await page.getByTestId('drawer').boundingBox())!.x);
  await capture('07-replay-scrubber', 'replay');

  await page.getByTestId('btn-branch-sandbox').click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(cards(page)).toHaveCount(8);
  await expect(page.getByTestId('action-pass')).toBeInViewport();
  await capture('08-compact-1280x720', 'sandbox');
});

const SIZES = [[1920, 1080], [2560, 1440], [1440, 900], [1280, 720], [390, 844]] as const;
for (const [width, height] of SIZES) test(`audit night against day at ${width}x${height}`, async ({ page }) => {
  const errors: string[] = [];
  const size = `${width}x${height}`;
  await page.setViewportSize({ width, height });
  await openHub(page, errors);
  await saveAuditShot(page, `14c-title-${size}-night-ko`);
  await page.getByTestId('nav-theme-toggle').click();
  await saveAuditShot(page, `14c-title-${size}-day-ko`);
  await page.getByTestId('nav-theme-toggle').click();
  // The editor needs the width of a desk.
  await page.setViewportSize({ width: Math.max(width, 1280), height: Math.max(height, 720) });
  await startHotseat(page);
  await openInSandbox(page);
  await populate(page);
  await closeDrawer(page);
  await page.setViewportSize({ width, height });
  await page.mouse.move(0, 0);
  const board = page.getByTestId('svg-board');
  await expect(board).toHaveAttribute('data-overview', 'true');
  expect(await board.boundingBox()).toEqual({ x: 0, y: 0, width, height });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  // The same language, deal, position and camera, by moonlight and by sun.
  const camera = await board.getAttribute('viewBox');
  await saveAuditShot(page, `14-board-${size}-night-ko`);
  const night = { country: await lightness(page, COUNTRY), cloud: await lightness(page, CLOUD) };
  await switchTable(page, 'nav-theme-toggle');
  await page.mouse.move(0, 0);
  await expect(page.locator('.board-world')).toHaveAttribute('data-theme', 'day');
  await expect(board).toHaveAttribute('viewBox', camera!);
  await saveAuditShot(page, `14-board-${size}-day-ko`);
  const day = { country: await lightness(page, COUNTRY), cloud: await lightness(page, CLOUD) };
  writeFileSync(fileURLToPath(new URL(`../../test-results/visual-audit/lightness-${size}.json`, import.meta.url)), JSON.stringify({ night, day }));
  await switchTable(page, 'nav-theme-toggle');
  await page.mouse.move(0, 0);
  if (width < 1024) return expect(errors).toEqual([]);
  expect.soft(night.country[1]!, 'Night').toBeGreaterThanOrEqual(27);
  expect.soft(night.country[1]!, 'Night').toBeLessThanOrEqual(33);
  expect.soft(day.country[1]!, 'Day').toBeGreaterThanOrEqual(46);
  expect.soft(day.country[1]!, 'Day').toBeLessThanOrEqual(52);
  expect.soft(day.country[1]! - night.country[1]!, 'Between night and day').toBeGreaterThanOrEqual(16);

  await test.step('everything keeps the proportions it has at other sizes', async () => {
    const shape = () => page.evaluate(() => {
      const size = (css: string) => {
        const { width, height } = document.querySelector<HTMLElement>(css)!.getBoundingClientRect();
        return width / height;
      };
      const [a, b] = [...document.querySelectorAll<HTMLElement>('[data-testid="hand-bar"] [data-testid^="card-"]')].slice(3, 5);
      const slot = document.querySelector('[data-testid="slot-birmingham-0"] rect')!.getBoundingClientRect();
      return {
        card: a!.offsetWidth / a!.offsetHeight,
        stride: (b!.getBoundingClientRect().x - a!.getBoundingClientRect().x) / a!.offsetWidth,
        medallion: size('.steam-medallion'), slot: slot.width / slot.height,
      };
    });
    const wide = await shape();
    await page.setViewportSize(width === 1440 ? { width: 1920, height: 1080 } : { width: 1440, height: 900 });
    await expect(board).toHaveAttribute('data-overview', 'true');
    const usual = await shape();
    for (const key of Object.keys(usual) as (keyof typeof usual)[]) expect.soft(Math.abs(wide[key] - usual[key]), key).toBeLessThan(0.03);
    await page.setViewportSize({ width, height });
  });
  await page.getByTestId('action-pass').click();
  await cards(page).nth(3).hover({ position: { x: 24, y: 24 } });
  await expect(cards(page).nth(3)).toBeInViewport({ ratio: 0.99 });
  await page.waitForTimeout(300);
  await saveAuditShot(page, `14b-card-lifted-${size}`);
  expect(errors).toEqual([]);
});

for (const [width, height] of SIZES) test(`audit every window at ${width}x${height}`, async ({ page }) => {
  const errors: string[] = [];
  const size = `${width}x${height}`;
  await page.setViewportSize({ width, height });
  await openHub(page, errors);
  const windows = { 'local-setup': openLocalModal, online: openOnlineModal, 'sandbox-replay': openSandboxModal, 'sign-in': openAuthModal };
  for (const [name, open] of Object.entries(windows)) {
    const dialog = await open(page);
    if (name === 'online') await expect(page.getByTestId('live-rooms')).not.toContainText('불러오는 중');
    expect(await dialog.locator('.steam-modal-body').evaluate((el) => el.scrollWidth - el.clientWidth), name).toBeLessThanOrEqual(1);
    const box = (await dialog.boundingBox())!;
    expect(Math.min(box.x, box.y, width - box.x - box.width, height - box.y - box.height), name).toBeGreaterThanOrEqual(0);
    await saveAuditShot(page, `16-${name}-${size}`);
    if (name === 'sign-in') {
      await page.getByTestId('auth-tab-register').click();
      await saveAuditShot(page, `16-sign-up-${size}`);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
  await startHotseat(page);
  await openGameMenu(page);
  await page.mouse.move(0, 0);
  await saveAuditShot(page, `16-game-menu-${size}`);
  await closeGameMenu(page);
  await openDrawerTab(page, 'log');
  await page.mouse.move(0, 0);
  await saveAuditShot(page, `16-log-${size}`);
  // With a game kept on the device, its row is in the window of its kind.
  await openGameMenu(page);
  await page.getByTestId('btn-leave-table').click();
  await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
  await page.reload();
  await openLocalModal(page);
  await expect(page.getByTestId('btn-resume-local')).toBeVisible();
  await saveAuditShot(page, `16-local-setup-saved-${size}`);
  await page.keyboard.press('Escape');
  await openAuthModal(page);
  await expect(page.getByTestId('btn-google')).toBeVisible();
  await saveAuditShot(page, `16-sign-in-google-${size}`);
  await page.keyboard.press('Escape');

  await openSandboxModal(page);
  await page.getByTestId('sandbox-count-4').click();
  await page.getByTestId('btn-start-sandbox').click();
  await finishGame(page, [96, 131, 118, 74]);
  const score = page.getByTestId('score-modal');
  await expect(page.getByTestId('score-winner')).toHaveText(/2 승리$/);
  await expect(score.getByTestId(/^score-seat-/).first()).toHaveAttribute('data-rank', '1');
  // Who won and by how much needs no scrolling. The rest is folded.
  await expect(score.locator('.score-seats')).toBeInViewport({ ratio: 1 });
  await expect(score.locator('.score-table')).toBeHidden();
  await saveAuditShot(page, `17-game-end-${size}`);
  await page.getByTestId('score-detail').locator('summary').click();
  await expect(score.locator('.score-table')).toBeVisible();
  await saveAuditShot(page, `17-game-end-details-${size}`);
  expect(errors).toEqual([]);
});

test('audit a game that ends in a tie', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);
  await openSandboxModal(page);
  await page.getByTestId('sandbox-count-3').click();
  await page.getByTestId('btn-start-sandbox').click();
  await finishGame(page, [104, 104, 88]);
  await expect(page.getByTestId('score-winner')).toContainText('공동 승리');
  await expect(page.getByTestId('score-modal').locator('[data-rank="1"]')).toHaveCount(2);
  await saveAuditShot(page, '17-game-end-tie');
  expect(errors).toEqual([]);
});

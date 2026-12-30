import { expect, test } from '@playwright/test';
import { exportJson, importFromHub, placeLink, placeTile } from './sandbox.js';
import {
  buildLink, cards, closeDrawer, draftAction, expectSilentBoard, horizontalOverflow, openDrawerTab, openHub,
  openOnlineModal, saveAuditShot, startHotseat, switchTableThemeAndLanguage, useMenu,
} from './table.js';

test('audit the bilingual hub, populated board, mat, rail editor, replay and compact table', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);

  async function capture(name: string, view: 'hub' | 'sandbox' | 'replay', dayEnglish = false) {
    await test.step(name, async () => {
      await expect(page.locator('html')).toHaveAttribute('lang', dayEnglish ? 'en' : 'ko');
      await expect(page.locator('html')).toHaveAttribute('data-theme', dayEnglish ? 'day' : 'night');
      if (view !== 'hub') await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', view);
      await page.mouse.move(0, 0);
      if (view !== 'hub') {
        const clipped = await page.getByTestId('turn-order').locator('dt, dd').evaluateAll((fields) =>
          fields.filter((field) => field.scrollWidth > field.clientWidth ||
            field.clientHeight > Math.ceil(parseFloat(getComputedStyle(field).lineHeight)))
            .map((field) => field.textContent));
        expect.soft(clipped, 'Truncated or wrapped player statistics').toEqual([]);
        await expect(cards(page)).toHaveCount(8);
        await expect(cards(page).first()).toBeInViewport({ ratio: 0.3 });
        await expect(cards(page).last()).toBeInViewport({ ratio: 0.3 });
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
  }

  async function switchTitleThemeAndLanguage() {
    await page.getByTestId('nav-theme-toggle').click();
    await page.getByTestId('nav-lang-toggle').click();
  }

  await openOnlineModal(page);
  await expect(page.getByTestId('live-rooms')).not.toContainText('불러오는 중');
  await page.keyboard.press('Escape');
  await capture('01-hub-night-ko', 'hub');
  await switchTitleThemeAndLanguage();
  await capture('02-hub-day-en', 'hub', true);
  await switchTitleThemeAndLanguage();

  // Branch a fixed deal so the cards, first player and merchants stay reproducible.
  await startHotseat(page);
  await useMenu(page, 'btn-open-in-sandbox');
  await openDrawerTab(page, 'sandbox');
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
  await closeDrawer(page);
  // The table opens on the whole map, with nothing on it but the board.
  const board = page.getByTestId('svg-board');
  await expect(board).toHaveAttribute('data-overview', 'true');
  await expectSilentBoard(page);
  await capture('03-board-night-ko', 'sandbox');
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
  await useMenu(page, 'btn-network-overlay');
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'network');
  await capture('03c-network-night', 'sandbox');
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'off');
  // An action that wants a card brings the whole hand up.
  await page.getByTestId('action-pass').click();
  await expect(cards(page).first()).toBeInViewport({ ratio: 0.99 });
  await capture('03f-cards-raised-ko', 'sandbox');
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
  await draftAction(page, 'loan');
  await switchTableThemeAndLanguage(page);
  await capture('04-board-day-en', 'sandbox', true);
  await switchTableThemeAndLanguage(page);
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

  await openDrawerTab(page, 'sandbox');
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
  const history = await exportJson(page, 'btn-export-table');
  await importFromHub(page, history, 'replay');
  await page.getByTestId('toast').click();
  await page.getByTestId('replay-range').fill('2');
  await expect(page.getByTestId('replay-step')).toHaveText('2 / 4 단계');
  await expect(page.getByTestId('replay-scrubber')).toBeVisible();
  await capture('07-replay-scrubber', 'replay');

  await page.getByTestId('btn-branch-sandbox').click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(cards(page)).toHaveCount(8);
  await expect(page.getByTestId('action-pass')).toBeInViewport();
  await capture('08-compact-1280x720', 'sandbox');
});

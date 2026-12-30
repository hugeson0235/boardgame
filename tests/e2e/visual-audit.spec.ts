import { expect, test } from '@playwright/test';
import { exportJson, importFromHub, placeLink, placeTile } from './sandbox.js';
import {
  buildLink, cards, closeDrawer, draftAction, horizontalOverflow, openDrawerTab, openGameMenu, openHub,
  openOnlineModal, saveAuditShot, startHotseat, switchTableThemeAndLanguage,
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
        await expect(cards(page).first()).toBeInViewport({ ratio: 0.45 });
        await expect(cards(page).last()).toBeInViewport({ ratio: 0.45 });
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
  await openGameMenu(page);
  await page.getByTestId('btn-open-in-sandbox').click();
  await expect(page.getByTestId('game-menu-modal')).toHaveCount(0);
  await page.getByTestId('btn-toggle-hints').click();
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
  await draftAction(page, 'loan');
  await expect(page.getByTestId('preview-cash')).toBeVisible();
  await capture('03-board-night-ko', 'sandbox');
  await page.getByTestId('action-reset').click();
  await page.getByTestId('board-zoom-reset').click();
  await expect(page.getByTestId('board-zoom-reset')).toHaveAttribute('data-overview', 'true');
  await capture('03b-overview-night-ko', 'sandbox');
  await page.getByTestId('btn-network-overlay').click();
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'network');
  await page.getByTestId('btn-market-expand').click();
  await expect(page.getByTestId('btn-market-expand')).toHaveAttribute('aria-expanded', 'true');
  await capture('03c-network-market-night', 'sandbox');
  await page.keyboard.press('Escape');
  await page.getByTestId('btn-network-overlay').click();
  await page.getByTestId('btn-network-overlay').click();
  await expect(page.getByTestId('network-overlay')).toHaveAttribute('data-mode', 'off');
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
  await page.getByTestId('board-zoom-reset').click();
  await expect(page.getByTestId('board-zoom-reset')).toHaveAttribute('data-overview', 'false');
  await draftAction(page, 'loan');
  await switchTableThemeAndLanguage(page);
  await capture('04-board-day-en', 'sandbox', true);
  await switchTableThemeAndLanguage(page);
  await page.getByTestId('action-reset').click();
  await openDrawerTab(page, 'mat');
  await expect(page.getByTestId('player-mat-panel')).toBeVisible();
  await expect(page.getByTestId('mat-view-table')).toHaveAttribute('aria-checked', 'true');
  await capture('05-player-mat-night', 'sandbox');
  // Verify Table <-> Physical Mat toggle and panoramic drawer collapse/expand
  await page.getByTestId('mat-view-physical').click();
  await expect(page.getByTestId('mat-view-physical')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('mat-view-table').click();
  await expect(page.getByTestId('mat-view-table')).toHaveAttribute('aria-checked', 'true');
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
  await buildLink(page, 'birmingham-dudley', 'p1', 5);
  for (const kind of ['loan', 'pass', 'loan'] as const) {
    await draftAction(page, kind);
    await page.getByTestId('action-confirm').click();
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

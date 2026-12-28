import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { exportJson, importFromHub, placeLink, placeTile } from './sandbox.js';
import { buildLink, cards, draftAction, openHub } from './table.js';

test('audit the bilingual hub, populated board, mat, rail editor, replay and compact table', async ({ page }) => {
  const errors: string[] = [];
  await openHub(page, errors);

  async function capture(name: string, view: 'hub' | 'sandbox' | 'replay', dayEnglish = false) {
    await test.step(name, async () => {
      await expect(page.locator('html')).toHaveAttribute('lang', dayEnglish ? 'en' : 'ko');
      await expect(page.locator('html')).toHaveAttribute('data-theme', dayEnglish ? 'day' : 'night');
      if (view !== 'hub') await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', view);
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      if (view !== 'hub') {
        const clipped = await page.getByTestId('turn-order').locator('dt, dd').evaluateAll((fields) =>
          fields.filter((field) => field.scrollWidth > field.clientWidth ||
            field.clientHeight > Math.ceil(parseFloat(getComputedStyle(field).lineHeight)))
            .map((field) => field.textContent));
        expect.soft(clipped, 'Truncated or wrapped player statistics').toEqual([]);
        await expect(cards(page)).toHaveCount(8);
        await expect(cards(page).first()).toBeInViewport({ ratio: 0.99 });
        await expect(cards(page).last()).toBeInViewport({ ratio: 0.99 });
      }
      // The hub has a game illustration. The interactive map exists only at the table.
      const svg = view === 'hub'
        ? page.getByTestId(/^game-card-/).first().locator('svg')
        : page.getByTestId('svg-board');
      await expect(svg).toBeVisible();
      const box = await svg.boundingBox();
      expect(box?.width).toBeGreaterThan(0);
      expect(box?.height).toBeGreaterThan(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(2);
      const path = fileURLToPath(new URL(`../../test-results/visual-audit/${name}.png`, import.meta.url));
      await page.screenshot({ path, animations: 'disabled', scale: 'css' });
      expect(errors).toEqual([]);
    });
  }

  async function switchThemeAndLanguage() {
    await page.getByTestId('nav-theme-toggle').click();
    await page.getByTestId('nav-lang-toggle').click();
  }

  await expect(page.getByTestId('live-rooms')).not.toContainText('불러오는 중');
  await capture('01-hub-night-ko', 'hub');
  await switchThemeAndLanguage();
  await capture('02-hub-day-en', 'hub', true);
  await switchThemeAndLanguage();

  // Branch a fixed deal so the cards, first player and merchants stay reproducible.
  await page.getByTestId('hotseat-seed').fill('canal-6');
  await page.getByTestId('hotseat-name-0').fill('Ada');
  await page.getByTestId('hotseat-name-1').fill('James');
  await page.getByTestId('hotseat-curtain-toggle').uncheck();
  await page.getByTestId('btn-start-hotseat').click();
  await page.getByTestId('btn-open-in-sandbox').click();
  await page.getByTestId('btn-toggle-hints').click();
  await page.getByTestId('tab-sandbox').click();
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
  await page.getByTestId('tab-action').click();
  await draftAction(page, 'loan');
  await expect(page.getByTestId('preview-cash')).toBeVisible();
  await capture('03-board-night-ko', 'sandbox');
  await switchThemeAndLanguage();
  await capture('04-board-day-en', 'sandbox', true);
  await switchThemeAndLanguage();
  await page.getByTestId('action-reset').click();
  await page.getByTestId('tab-mat').click();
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
  await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', 'true');
  // Verify card hover illuminates legal build targets on the SVG board
  await cards(page).first().hover();
  await expect(page.getByTestId('hover-preview')).toBeVisible();
  await page.mouse.move(0, 0);

  await page.getByTestId('tab-sandbox').click();
  await page.getByTestId('sandbox-rail-jump').click();
  await expect(page.getByTestId('board-era')).toHaveAttribute('data-era', 'rail');
  await placeLink(page, 'birmingham-coventry', 'p2');
  await placeLink(page, 'cannock-walsall', 'p2');
  await placeLink(page, 'walsall-wolverhampton', 'p1');
  await placeLink(page, 'kidderminster-worcester', 'p2');
  await page.getByTestId('sandbox-rail-jump').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('sandbox-editor-panel')).toBeVisible();
  await capture('06-sandbox-rail-era', 'sandbox');

  await page.getByTestId('tab-action').click();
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

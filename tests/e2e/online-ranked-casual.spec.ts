import { randomUUID } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';
import type { GameView, ServerMessage } from '../../apps/web/src/api/types.js';
import { cards, draftAction, inMenu, openDrawerTab, openHub, openOnlineModal, useMenu } from './table.js';

type Clients = { host: Page; second: Page; guest: Page };

async function identify(page: Page, name: string, guest = false) {
  await page.getByTestId('btn-auth-open').click();
  await expect(page.getByTestId('auth-modal')).toBeVisible();
  // This server knows no Google account, so nothing is said about one.
  for (const id of ['btn-google', 'google-note']) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId(guest ? 'auth-tab-guest' : 'auth-tab-register').click();
  if (!guest) {
    await expect(page.getByTestId('auth-username')).toHaveCount(0);
    await page.getByTestId('auth-email').fill(`${name}_${randomUUID().slice(0, 8)}@example.test`);
    await page.getByTestId('auth-password').fill('Brass-test-2026');
  }
  await page.getByTestId('auth-displayName').fill(name);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('nav-user')).toContainText(name);
  await expect(page.getByTestId('auth-modal')).toHaveCount(0);
}

const test = base.extend<{ clients: Clients }>({
  clients: async ({ page: host, browser, baseURL, viewport }, use) => {
    const secondContext = await browser.newContext({ baseURL, viewport });
    const guestContext = await browser.newContext({ baseURL, viewport });
    try {
      const second = await secondContext.newPage();
      const guest = await guestContext.newPage();
      const errors: string[] = [];
      await Promise.all([host, second, guest].map((page) => openHub(page, errors)));
      await Promise.all([identify(host, 'Ada'), identify(second, 'James'), identify(guest, 'Observer', true)]);
      const hostViews = recordViews(host);
      const secondViews = recordViews(second);
      const guestViews = recordViews(guest);
      await use({ host, second, guest });
      expect(errors).toEqual([]);
      checkPrivacy(hostViews, 'Ada');
      checkPrivacy(secondViews, 'James');
      checkPrivacy(guestViews);
    } finally {
      await Promise.all([secondContext.close(), guestContext.close()]);
    }
  },
});

async function createRoom(host: Page, mode: 'casual' | 'ranked') {
  await openOnlineModal(host);
  await host.getByTestId(`room-mode-${mode}`).click();
  await host.getByTestId('room-count-2').click();
  await expect(host.getByTestId(/^room-variant-/)).toHaveCount(0);
  const created = host.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/rooms');
  await host.getByTestId('btn-create-room').click();
  expect((await created).postDataJSON()).toMatchObject({ mode, variant: 'standard', maxPlayers: 2 });
  await expect(host.getByTestId('btn-start-game')).toBeDisabled();
  const code = await host.getByTestId('room-code').innerText();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  await host.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await host.bringToFront();
  await host.getByTestId('btn-copy-code').click();
  await expect.poll(() => host.evaluate(() => navigator.clipboard.readText())).toBe(code);
  return code;
}

async function joinByCode(second: Page, code: string) {
  await openOnlineModal(second);
  await second.getByTestId('input-room-code').fill(code);
  await second.getByTestId('btn-join-code').click();
  await expect(second.getByTestId('room-code')).toHaveText(code);
  await expect(second.getByTestId('seat-1')).toContainText('James');
}

async function findRoom(guest: Page, code: string) {
  await openOnlineModal(guest);
  await guest.getByTestId('live-rooms').getByRole('button', { name: '새로고침' }).click();
  const row = guest.getByTestId(`room-row-${code}`);
  await expect(row).toBeVisible();
  return row;
}

async function startGame(host: Page, second: Page) {
  await expect(host.getByTestId('btn-start-game')).toBeDisabled();
  await second.getByTestId('btn-ready').click();
  await host.getByTestId('btn-start-game').click();
  for (const page of [host, second]) {
    await expect(page.getByTestId('page-play')).toHaveAttribute('data-mode', 'online');
    await expect(cards(page)).toHaveCount(8);
  }
  // The server shuffles first player independently of who hosted the room.
  return await host.getByTestId('action-loan').isEnabled() ? host : second;
}

function recordViews(page: Page) {
  const views: GameView[] = [];
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      const message: ServerMessage = JSON.parse(payload.toString());
      if (message.type === 'game:state') views.push(message.payload);
    });
  });
  return views;
}

function checkPrivacy(views: GameView[], owner?: string) {
  // Hiding a hand in React alone would still leak it over the socket.
  expect(views.map((v) => v.reason)).toEqual(expect.arrayContaining(['start', 'action']));
  for (const { view, hints } of views) {
    expect(view).not.toHaveProperty('seed');
    expect(view).not.toHaveProperty('drawDeck');
    expect(view.players.filter((p) => 'hand' in p).map((p) => p.displayName)).toEqual(owner ? [owner] : []);
    for (const player of view.players) {
      if (player.displayName === owner) expect(player.hand).toHaveLength(player.handCount);
      for (const discard of player.discardPile) {
        if (discard.isFaceDown) expect(discard).not.toHaveProperty('card');
      }
    }
    if (!owner) expect(hints).toBeNull();
  }
}

async function handIds(page: Page) {
  return cards(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
}

test('casual play keeps hands private and synchronizes loans, undo votes, chat and pause', async ({ clients }) => {
  const { host, second, guest } = clients;
  const all = [host, second, guest];
  const code = await createRoom(host, 'casual');
  await joinByCode(second, code);
  const row = await findRoom(guest, code);
  await row.getByTestId('btn-room-spectate').click();
  await expect(guest.getByTestId('room-code')).toHaveText(code);
  await expect(guest).toHaveURL(/#\/watch\//);
  const actor = await startGame(host, second);
  const opponent = actor === host ? second : host;
  const name = actor === host ? 'Ada' : 'James';
  await expect(guest.getByTestId('page-play')).toHaveAttribute('data-mode', 'spectator');
  await expect(guest.getByTestId('hand-bar')).toHaveCount(0);
  await expect(guest.getByTestId(/^card-/)).toHaveCount(0);
  await inMenu(guest, async (menu) => {
    await expect(menu.getByTestId('table-mode')).toContainText(code);
    await expect(menu.getByTestId('btn-request-undo')).toHaveCount(0);
    await expect(menu.getByTestId('btn-toggle-hints')).toHaveCount(0);
  });
  const before = await handIds(actor);
  const otherHand = await handIds(opponent);
  expect(new Set([...before, ...otherHand]).size).toBe(16);
  await inMenu(actor, async (menu) => {
    await expect(menu.getByTestId('table-mode')).toHaveText(`일반 · 초대 코드 ${code} · 관전자 1명`);
    await expect(menu.getByTestId('btn-request-undo')).toBeDisabled();
  });
  await expect(opponent.getByTestId('action-loan')).toBeDisabled();

  const borrower = (page: Page) => page.getByTestId(/^turn-player-/).filter({ hasText: name });
  await draftAction(actor, 'loan');
  // The others see a card leave the player's plaque for the pile, and only its back.
  const backs = [opponent, guest].map((page) => page.waitForSelector('[data-fx="card-fly"][data-to="discard"] .fx-card[data-side="back"]', { state: 'attached' }));
  await actor.getByTestId('action-confirm').click();
  await Promise.all(backs);
  for (const page of all) {
    await expect(borrower(page).getByTestId(/^money-/)).toHaveText('47');
    await expect(borrower(page).getByTestId(/^income-/)).toHaveText('-3');
    await expect(borrower(page)).not.toHaveAttribute('aria-current');
  }
  await expect(opponent.getByTestId('action-loan')).toBeEnabled();
  expect(await handIds(actor)).not.toEqual(before);
  expect(await handIds(opponent)).toEqual(otherHand);
  await useMenu(actor, 'btn-request-undo');
  for (const page of all) await expect(page.getByTestId('undo-banner')).toBeVisible();
  await expect(guest.getByTestId('undo-approve')).toHaveCount(0);
  await opponent.getByTestId('undo-approve').click();
  for (const page of all) {
    await expect(page.getByTestId('undo-banner')).toHaveCount(0);
    await expect(borrower(page).getByTestId(/^money-/)).toHaveText('17');
    await expect(borrower(page).getByTestId(/^income-/)).toHaveText('0');
    await expect(borrower(page)).toHaveAttribute('aria-current', 'true');
    await openDrawerTab(page, 'chat');
  }
  expect(await handIds(actor)).toEqual(before);
  expect(await handIds(opponent)).toEqual(otherHand);
  await inMenu(actor, (menu) => expect(menu.getByTestId('btn-request-undo')).toBeDisabled());
  const message = 'Ready for another canal?';
  // With the drawer away, only an unread message puts a mark on the log's tab.
  await second.getByTestId('tab-action').click();
  await expect(second.getByTestId('btn-drawer-toggle')).toHaveText('게임 기록');
  await host.getByTestId('chat-input').fill(message);
  await host.getByTestId('chat-send').click();
  await expect(second.getByTestId('btn-drawer-toggle')).toHaveText('게임 기록1');
  await openDrawerTab(second, 'chat');
  for (const page of all) {
    await expect(page.getByTestId('chat-panel').getByText(message, { exact: true })).toBeVisible();
  }
  await useMenu(host, 'btn-pause');
  for (const page of all) await expect(page.getByTestId('connection-notice')).toContainText('일시정지');
  await expect(actor.getByTestId('action-loan')).toBeDisabled();
  await inMenu(guest, (menu) => expect(menu.getByTestId('btn-resume')).toHaveCount(0));
  await useMenu(second, 'btn-resume');
  for (const page of all) await expect(page.getByTestId('connection-notice')).toHaveCount(0);
  await expect(actor.getByTestId('action-loan')).toBeEnabled();
  await expect(guest.getByTestId(/^card-/)).toHaveCount(0);
});

async function expectAccountPrompt(guest: Page) {
  await expect(guest.getByTestId('auth-modal')).toContainText('랭크 로그인');
  await expect(guest.getByTestId('auth-email')).toBeVisible();
  await expect(guest.getByTestId('auth-tab-guest')).toHaveCount(0);
  await guest.keyboard.press('Escape');
  await expect(guest.getByTestId('auth-modal')).toHaveCount(0);
}

test('ranked seats require accounts and players cannot undo even after a move', async ({ clients }) => {
  const { host, second, guest } = clients;
  const code = await createRoom(host, 'ranked');
  const row = await findRoom(guest, code);
  await row.getByTestId('btn-room-spectate').click();
  await guest.getByTestId('btn-take-seat').click();
  await expectAccountPrompt(guest);
  await guest.getByTestId('btn-leave-room').click();
  await openOnlineModal(guest);
  await row.getByTestId('btn-room-join').click();
  await expectAccountPrompt(guest);
  await guest.getByTestId('input-room-code').fill(code.toLowerCase());
  await guest.getByTestId('btn-join-code').click();
  await expectAccountPrompt(guest);
  await guest.getByTestId('room-mode-ranked').click();
  await guest.getByTestId('btn-create-room').click();
  await expectAccountPrompt(guest);
  await expect(guest.getByTestId('nav-user')).toContainText('Observer');
  await expect(host.getByTestId('seat-1')).toHaveCount(0);

  await row.getByTestId('btn-room-spectate').click();
  await expect(guest.getByTestId('room-code')).toHaveText(code);
  await joinByCode(second, code);
  const actor = await startGame(host, second);
  await expect(guest.getByTestId('page-play')).toHaveAttribute('data-mode', 'spectator');
  await expect(guest.getByTestId(/^card-/)).toHaveCount(0);
  await draftAction(actor, 'loan');
  await actor.getByTestId('action-confirm').click();
  for (const page of [host, second]) {
    await inMenu(page, async (menu) => {
      await expect(menu.getByTestId('table-mode')).toContainText('랭크');
      for (const id of ['btn-request-undo', 'btn-undo', 'btn-pause']) await expect(menu.getByTestId(id)).toHaveCount(0);
    });
  }
  await expect(guest.getByTestId(/^money-/).filter({ hasText: '47' })).toHaveCount(1);
});

test('a slow session check does not sign out someone who has just signed in', async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  const errors: string[] = [];
  await openHub(page, errors);
  await identify(page, 'Observer', true);
  const checked = page.waitForResponse('**/api/auth/me');
  answer();
  await (await checked).finished();
  // Give the late answer a few frames to reach the page.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
  await expect(page.getByTestId('nav-user')).toContainText('Observer');
  expect(errors).toEqual([]);
});

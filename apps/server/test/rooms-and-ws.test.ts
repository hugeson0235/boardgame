import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SecretHandState } from './helpers/secret-hand-game.js';
import { GAME_ID, secretHandGame } from './helpers/secret-hand-game.js';
import {
  Browser,
  createGuest,
  playToEnd,
  playTurn,
  registerUser,
  Socket,
  startApp,
  startGame,
  type Table,
} from './helpers/harness.js';

let app: FastifyInstance;
beforeEach(async () => {
  app = await startApp();
});
afterEach(async () => {
  await app.close();
});

const createRoom = async (host: Browser, body: object = {}) =>
  (await host.post('/api/rooms', { gameId: GAME_ID, mode: 'casual', ...body })).body.room;

/** Ground truth, rebuilt from what the database persisted. */
async function trueState(table: Table): Promise<SecretHandState> {
  const match = (await app.ctx.repos.findMatch(table.matchId))!;
  const replay = await app.ctx.repos.getReplay(match);
  return replay.actions.reduce(
    (state, a) => secretHandGame.applyAction(state, a.playerId, a.action as never).state,
    secretHandGame.createInitialState(match.configJson, match.seed),
  );
}

const mentions = (socket: Socket, card: string) =>
  socket.frames.some((frame) => new RegExp(`${card}(?!\\d)`).test(frame));

describe('rooms over REST', () => {
  it('lists games and health', async () => {
    const browser = new Browser(app);
    expect((await browser.get('/api/games')).body.games[0].id).toBe(GAME_ID);
    expect((await browser.get('/api/health')).body).toEqual({ ok: true, games: [GAME_ID] });
  });

  it('creates, lists, joins by code or id, and fetches', async () => {
    const [host, second, third] = await Promise.all(['ann', 'bob', 'cat'].map((n) => registerUser(app, n)));
    const room = await createRoom(host!, { maxPlayers: 3 });
    expect(room.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(room).toMatchObject({ status: 'lobby', hostId: host!.id, playerCount: 1, variant: 'standard' });

    expect((await second!.post(`/api/rooms/join/${room.code.toLowerCase()}`)).status).toBe(200);
    expect((await second!.post(`/api/rooms/join/${room.code}`)).body.room.playerCount).toBe(2);
    expect((await third!.post(`/api/rooms/join/${room.id}`)).body.room.playerCount).toBe(3);
    const full = await (await createGuest(app, 'late')).post(`/api/rooms/join/${room.code}`);
    expect([full.status, full.body.error.code]).toEqual([409, 'ROOM_FULL']);

    const { rooms } = (await new Browser(app).get('/api/rooms')).body;
    expect(rooms).toMatchObject([{ id: room.id, playerCount: 3, spectatorCount: 0 }]);
    expect((await host!.get(`/api/rooms/${room.id}`)).body.room.seats).toHaveLength(3);
    expect((await host!.get('/api/rooms/nope')).status).toBe(404);
  });

  it('never double-books a seat under concurrent joins', async () => {
    const host = await registerUser(app, 'ann');
    const room = await createRoom(host, { maxPlayers: 3 });
    const guests = await Promise.all([1, 2, 3, 4].map((n) => createGuest(app, `g${n}`)));
    const statuses = await Promise.all(
      guests.map(async (g) => (await g.post(`/api/rooms/join/${room.code}`)).status),
    );
    expect(statuses.sort()).toEqual([200, 200, 409, 409]);
    const seats = await app.ctx.repos.listSeats(room.id);
    expect(seats.map((s) => s.seatIndex)).toEqual([0, 1, 2]);
  });

  it('validates creation', async () => {
    const host = await registerUser(app, 'ann');
    const code = async (body: object) =>
      (await host.post('/api/rooms', { gameId: GAME_ID, mode: 'casual', ...body })).body.error.code;
    expect(await code({ gameId: 'chess' })).toBe('UNKNOWN_GAME');
    expect(await code({ variant: 'nope' })).toBe('UNKNOWN_VARIANT');
    expect(await code({ maxPlayers: 5 })).toBe('INVALID_PLAYER_COUNT');
    expect(await code({ mode: 'weird' })).toBe('VALIDATION_ERROR');
    expect((await new Browser(app).post('/api/rooms', { gameId: GAME_ID, mode: 'casual' })).status).toBe(401);
  });

  it('hands over the host role on leave and closes an emptied lobby', async () => {
    const host = await registerUser(app, 'ann');
    const guest = await createGuest(app, 'gus');
    const room = await createRoom(host);
    await guest.post(`/api/rooms/join/${room.code}`);
    await host.post(`/api/rooms/${room.id}/leave`);
    expect((await guest.get(`/api/rooms/${room.id}`)).body.room.hostId).toBe(guest.id);
    expect((await host.post(`/api/rooms/${room.id}/leave`)).status).toBe(403);
    expect((await guest.post(`/api/rooms/${room.id}/leave`)).body).toEqual({ ok: true, closed: true });
    expect((await guest.get(`/api/rooms/${room.id}`)).status).toBe(404);
  });
});

describe('lobby over WebSocket', () => {
  it('rejects anonymous visitors, foreign origins and unknown rooms', async () => {
    const host = await registerUser(app, 'ann');
    const room = await createRoom(host);
    await expect(Socket.open(new Browser(app), room.id)).rejects.toThrow('401');
    await expect(Socket.open(host, room.id, '', { origin: 'https://evil.example' })).rejects.toThrow('403');
    await expect(Socket.open(host, 'room_missing')).rejects.toThrow('404');
    const allowed = await Socket.open(host, room.id, '', { origin: 'http://localhost:5173' });
    expect((await allowed.room()).seats[0]!.connected).toBe(true);
  });

  it('accepts a guest token in the query when cookies are unavailable', async () => {
    const host = await registerUser(app, 'ann');
    const room = await createRoom(host);
    const cookieless = new Browser(app);
    const { guestToken } = (await cookieless.post('/api/auth/guest', { displayName: 'Tok' })).body;
    cookieless.cookies.clear();
    const socket = await Socket.open(cookieless, room.id, `?guestToken=${encodeURIComponent(guestToken)}`);
    expect((await socket.waitFor('room:state')).payload.you).toMatchObject({ displayName: 'Tok', role: 'spectator' });
  });

  it('manages seat, color, character and ready state with conflicts', async () => {
    const host = await registerUser(app, 'ann');
    const guest = await createGuest(app, 'gus');
    const room = await createRoom(host);
    await guest.post(`/api/rooms/join/${room.code}`);
    const a = await Socket.open(host, room.id);
    const b = await Socket.open(guest, room.id);

    expect(await a.request('seat:update', { seatIndex: 3, color: 'purple', characterId: 'brunel' })).toEqual({ ok: true });
    expect(await b.request('seat:update', { seatIndex: 3 })).toEqual({ ok: false, code: 'SEAT_TAKEN' });
    expect(await b.request('seat:update', { seatIndex: 4 })).toEqual({ ok: false, code: 'INVALID_SEAT' });
    expect(await b.request('seat:update', { color: 'purple' })).toEqual({ ok: false, code: 'COLOR_TAKEN' });
    expect(await b.request('seat:update', { characterId: 'brunel' })).toEqual({ ok: false, code: 'CHARACTER_TAKEN' });
    expect(await a.request('game:start')).toEqual({ ok: false, code: 'PLAYERS_NOT_READY' });
    expect(await b.request('seat:update', { ready: true })).toEqual({ ok: true });
    expect(await b.request('game:start')).toEqual({ ok: false, code: 'HOST_ONLY' });

    const { seats } = await b.room();
    expect(seats).toMatchObject([
      { seatIndex: 1, playerId: guest.id, isGuest: true, ready: true },
      { seatIndex: 3, playerId: host.id, color: 'purple', characterId: 'brunel' },
    ]);
    expect(await app.ctx.repos.listSeats(room.id)).toMatchObject([{ seatIndex: 1 }, { seatIndex: 3 }]);
  });

  it('refuses to start alone and survives malformed frames', async () => {
    const host = await registerUser(app, 'ann');
    const socket = await Socket.open(host, (await createRoom(host)).id);
    expect(await socket.request('game:start')).toEqual({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
    for (const frame of ['{', 'null', '[]', '{"type":"nope"}', '{"type":"game:action","payload":{"action":null}}']) {
      const before = socket.messages.filter((m) => m.type === 'error').length;
      socket.sendRaw(frame);
      await socket.request('ping');
      expect(socket.messages.filter((m) => m.type === 'error').length).toBe(before + 1);
    }
    expect((await socket.waitFor('error', (m) => m.requestId === undefined)).payload.code).toBe('INVALID_MESSAGE');
  });
});

describe('playing over WebSocket', () => {
  let table: Table;
  beforeEach(async () => {
    table = await startGame([await registerUser(app, 'ann'), await createGuest(app, 'gus')], { mode: 'casual' });
  });

  it('never sends a hidden card to anyone but its holder, through a whole game', async () => {
    const [ann, gus] = table.players as [Browser, Browser];
    const [a, g] = table.sockets as [Socket, Socket];
    const spectator = await Socket.open(await createGuest(app, 'sue'), table.room.id, '?role=spectator');
    expect((await spectator.waitFor('room:state')).payload.you.role).toBe('spectator');

    for (;;) {
      const truth = await trueState(table);
      const [annView, gusView, spectatorView] = await Promise.all([a.game(), g.game(), spectator.game()]);
      expect(annView.view.hand).toEqual(truth.hands[ann.id]);
      expect(gusView.view.hand).toEqual(truth.hands[gus.id]);
      expect(spectatorView.view.hand).toBeNull();
      expect(spectatorView.hints).toBeNull();

      for (const card of truth.hands[ann.id]!) for (const s of [g, spectator]) expect(mentions(s, card)).toBe(false);
      for (const card of truth.hands[gus.id]!) for (const s of [a, spectator]) expect(mentions(s, card)).toBe(false);
      for (const card of truth.deck) for (const s of [a, g, spectator]) expect(mentions(s, card)).toBe(false);
      if (annView.isGameOver) break;
      await playTurn(table);
    }
    const { seed } = (await app.ctx.repos.findMatch(table.matchId))!;
    for (const socket of [a, g, spectator]) expect(mentions(socket, seed)).toBe(false);
  });

  it('gives a seated player the spectator view after spectator:join', async () => {
    const [a] = table.sockets as [Socket];
    await a.request('spectator:join');
    const game = await a.game();
    expect(game.view.hand).toBeNull();
    expect(await a.request('game:action', { action: { type: 'play', card: 'x' } })).toEqual({
      ok: false,
      code: 'NOT_SEATED',
    });
  });

  it('enforces turns, legality, staleness and spectator limits', async () => {
    const [a, g] = table.sockets as [Socket, Socket];
    const act = (socket: Socket, card: string, extra = {}) =>
      socket.request('game:action', { action: { type: 'play', card }, ...extra });
    const annCard = (await a.game()).view.hand![0]!;
    const gusCard = (await g.game()).view.hand![0]!;

    expect((await a.game()).hints).toEqual({ playable: (await a.game()).view.hand });
    expect(await act(g, gusCard)).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
    expect(await act(a, gusCard)).toEqual({ ok: false, code: 'CARD_NOT_IN_HAND' });
    expect(await act(a, annCard, { expectedSeq: 7 })).toEqual({ ok: false, code: 'STALE_STATE' });
    const spectator = await Socket.open(await createGuest(app, 'sue'), table.room.id);
    expect(await act(spectator, annCard)).toEqual({ ok: false, code: 'NOT_SEATED' });
    expect((await a.game()).seq).toBe(0);

    expect(await act(a, annCard, { expectedSeq: 0 })).toEqual({ ok: true });
    expect(await g.game()).toMatchObject({ seq: 1, reason: 'action', eventTypes: ['card-played', 'card-drawn'] });
    expect(await a.request('seat:update', { color: 'blue' })).toEqual({ ok: false, code: 'GAME_ALREADY_STARTED' });
    const late = await (await createGuest(app, 'late')).post(`/api/rooms/join/${table.room.code}`);
    expect(late.body.error.code).toBe('GAME_ALREADY_STARTED');
  });

  it('applies only one of several simultaneous identical actions', async () => {
    const [a] = table.sockets as [Socket];
    const card = (await a.game()).view.hand![0]!;
    const replies = await Promise.all(
      [1, 2, 3].map(() => a.request('game:action', { action: { type: 'play', card } })),
    );
    expect(replies.filter((r) => r.ok)).toHaveLength(1);
    expect(await app.ctx.repos.listActions(table.matchId)).toHaveLength(1);
  });

  it('keeps the live state intact when the engine throws mid-mutation', async () => {
    const [a] = table.sockets as [Socket];
    const before = (await a.game()).view;
    expect(await a.request('game:action', { action: { type: 'explode' } })).toEqual({ ok: false, code: 'INVALID_ACTION' });
    await playTurn(table);
    expect((await a.game()).view.handCounts).toEqual(before.handCounts);
  });

  it('delivers chat to everyone and replays history to newcomers', async () => {
    const [a, g] = table.sockets as [Socket, Socket];
    await a.request('chat:message', { text: '안녕하세요' });
    const message = await g.waitFor('chat:message');
    expect(message.payload).toMatchObject({ text: '안녕하세요', from: { displayName: 'ANN', role: 'player' } });
    const spectator = await Socket.open(await createGuest(app, 'sue'), table.room.id);
    expect((await spectator.waitFor('chat:history')).payload.messages).toHaveLength(1);
    expect(await a.request('chat:message', { text: '   ' })).toEqual({ ok: false, code: 'INVALID_MESSAGE' });
  });

  it('tracks disconnects and restores the private view on reconnect', async () => {
    const [a, g] = table.sockets as [Socket, Socket];
    await playTurn(table);
    const before = await g.game();
    await g.close();
    const isConnected = async (id: string) =>
      (await a.waitFor('room:state')).payload.room.seats.find((s) => s.playerId === id)!.connected;
    await expect.poll(() => isConnected(table.players[1]!.id)).toBe(false);

    const again = await Socket.open(table.players[1]!, table.room.id);
    await expect.poll(() => isConnected(table.players[1]!.id)).toBe(true);
    const after = await again.game();
    expect(after).toMatchObject({ seq: before.seq, view: before.view, reason: 'sync' });
  });

  it('keeps a seat for a player who leaves mid-game', async () => {
    const gus = table.players[1]!;
    expect((await gus.post(`/api/rooms/${table.room.id}/leave`)).body).toEqual({ ok: true, closed: false });
    const back = await Socket.open(gus, table.room.id);
    expect((await back.game()).view.hand).toHaveLength(2);
  });

  it('still shows the final state of a finished room to later visitors', async () => {
    await playToEnd(table);
    for (const socket of table.sockets) await socket.close();
    await expect.poll(async () => (await new Browser(app).get('/api/rooms')).body.rooms).toEqual([]);
    const socket = await Socket.open(table.players[0]!, table.room.id);
    expect(await socket.game()).toMatchObject({ isGameOver: true, status: 'finished' });
  });
});

describe('restart and static hosting', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bg-server-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('resumes a game from a database file after a restart', async () => {
    const sqlitePath = join(dir, 'nested', 'game.db');
    const first = await startApp({ sqlitePath });
    const table = await startGame([await registerUser(first, 'ann'), await registerUser(first, 'bob')], { mode: 'ranked' });
    await playTurn(table);
    const before = await table.sockets[1]!.game();
    await first.close();

    const second = await startApp({ sqlitePath });
    try {
      const bob = new Browser(second);
      for (const [name, value] of table.players[1]!.cookies) bob.cookies.set(name, value);
      const socket = await Socket.open(bob, table.room.id);
      expect(await socket.game()).toMatchObject({ seq: 1, view: before.view, currentPlayerIds: before.currentPlayerIds });
      expect((await socket.room()).seats.map((s) => s.connected)).toEqual([false, true]);
    } finally {
      await second.close();
    }
  });

  it('serves the web client with SPA fallback but never for API paths', async () => {
    writeFileSync(join(dir, 'index.html'), '<title>web</title>');
    writeFileSync(join(dir, 'app.js'), 'run()');
    const web = await startApp({ config: { webDistDir: dir } });
    try {
      const browser = new Browser(web);
      expect((await browser.get('/')).body).toContain('web');
      expect((await browser.get('/app.js')).body).toBe('run()');
      expect((await browser.get('/rooms/abc?x=1')).body).toContain('web');
      expect((await browser.get('/missing.js')).status).toBe(404);
      expect((await browser.get('/api/nope')).body.error.code).toBe('NOT_FOUND');
      expect((await browser.get('/ws/nope')).status).toBe(404);
    } finally {
      await web.close();
    }
  });
});

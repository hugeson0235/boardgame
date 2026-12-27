import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateElo } from '../src/rooms/elo.js';
import { GAME_ID } from './helpers/secret-hand-game.js';
import {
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

const accounts = (...names: string[]) => Promise.all(names.map((n) => registerUser(app, n)));
const statsOf = async (userId: string) => (await app.ctx.repos.listStats(GAME_ID, [userId]))[0];

describe('ranked rooms', () => {
  it('reject guests as host and as player, but let them spectate', async () => {
    const [ann] = await accounts('ann');
    const guest = await createGuest(app, 'gus');
    const hosted = await guest.post('/api/rooms', { gameId: GAME_ID, mode: 'ranked' });
    expect([hosted.status, hosted.body.error.code]).toEqual([403, 'RANKED_REQUIRES_ACCOUNT']);
    const { room } = (await ann!.post('/api/rooms', { gameId: GAME_ID, mode: 'ranked' })).body;
    const joined = await guest.post(`/api/rooms/join/${room.code}`);
    expect([joined.status, joined.body.error.code]).toEqual([403, 'RANKED_REQUIRES_ACCOUNT']);
    const socket = await Socket.open(guest, room.id);
    expect((await socket.room()).spectatorCount).toBe(1);
  });

  it('reject undo and pause', async () => {
    const table = await startGame(await accounts('ann', 'bob'), { mode: 'ranked' });
    await playTurn(table);
    const [a] = table.sockets as [Socket];
    expect(await a.request('undo:request')).toEqual({ ok: false, code: 'UNDO_FORBIDDEN_IN_RANKED' });
    expect(await a.request('undo:vote', { approve: true })).toEqual({ ok: false, code: 'UNDO_FORBIDDEN_IN_RANKED' });
    expect(await a.request('game:pause')).toEqual({ ok: false, code: 'PAUSE_FORBIDDEN_IN_RANKED' });
    expect((await a.game()).seq).toBe(1);
  });

  it('record results, Elo and stats exactly once per match', async () => {
    const players = await accounts('ann', 'bob', 'cat');
    const table = await startGame(players, { mode: 'ranked' });
    await playToEnd(table);
    const over = await table.sockets[0]!.waitFor('game:over');
    const { finalScores, winnerIds } = over.payload;

    const match = (await app.ctx.repos.findMatch(table.matchId))!;
    expect(match).toMatchObject({ status: 'finished', winnerUserIdsJson: winnerIds, finalScoresJson: finalScores });
    const expected = updateElo(finalScores, new Map());
    for (const score of finalScores) {
      expect(score).toMatchObject({ eloBefore: 1200, eloAfter: expected.get(score.playerId) });
      expect(await statsOf(score.playerId)).toMatchObject({
        rankedPlayed: 1,
        rankedWins: score.rank === 1 ? 1 : 0,
        casualPlayed: 0,
        eloRating: expected.get(score.playerId),
        bestScore: score.score,
        avgScore: score.score,
      });
    }

    const reply = await table.sockets[0]!.request('game:action', { action: { type: 'play', card: 'card-1' } });
    expect(reply).toEqual({ ok: false, code: 'GAME_FINISHED' });
    expect((await statsOf(players[0]!.id))!.rankedPlayed).toBe(1);
  });

  it('accumulate best and average score across matches that finish together', async () => {
    const players = await accounts('ann', 'bob');
    const tables = await Promise.all([1, 2, 3].map(() => startGame(players, { mode: 'ranked', variant: 'short' })));
    await Promise.all(tables.map(playToEnd));
    const [ann] = players;
    const scores = await Promise.all(
      tables.map(async (t) =>
        (await app.ctx.repos.findMatch(t.matchId))!.finalScoresJson!.find((s) => s.playerId === ann!.id)!.score,
      ),
    );
    const stats = (await statsOf(ann!.id))!;
    expect(stats.rankedPlayed).toBe(3);
    expect(stats.bestScore).toBe(Math.max(...scores));
    expect(stats.avgScore).toBeCloseTo(scores.reduce((a, b) => a + b) / 3);
  });

  it('leave nothing behind when saving the final action fails', async () => {
    const table = await startGame(await accounts('ann', 'bob'), { mode: 'ranked', variant: 'short' });
    for (let i = 0; i < 3; i++) await playTurn(table);
    const { sqlite } = app.ctx.database;
    sqlite.exec(`CREATE TRIGGER fail_stats BEFORE INSERT ON player_stats
      BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`);
    await expect(playTurn(table)).rejects.toThrow('INTERNAL_ERROR');
    expect(await app.ctx.repos.listActions(table.matchId)).toHaveLength(3);
    expect((await app.ctx.repos.findMatch(table.matchId))!.status).toBe('playing');
    expect(await table.sockets[0]!.game()).toMatchObject({ seq: 3, isGameOver: false });

    sqlite.exec('DROP TRIGGER fail_stats');
    await playTurn(table);
    expect((await app.ctx.repos.findMatch(table.matchId))!.status).toBe('finished');
  });
});

describe('casual rooms', () => {
  let table: Table;
  beforeEach(async () => {
    const [ann] = await accounts('ann');
    table = await startGame([ann!, await createGuest(app, 'gus'), await createGuest(app, 'hal')], { mode: 'casual' });
  });

  it('undo exactly one action once every opponent approves', async () => {
    const [a, g, h] = table.sockets as [Socket, Socket, Socket];
    await playTurn(table);
    const snapshots = await Promise.all(table.sockets.map(async (s) => (await s.game()).view));
    const firstAction = await app.ctx.repos.listActions(table.matchId);
    await playTurn(table);

    expect(await g.request('undo:request')).toEqual({ ok: true });
    expect((await a.waitFor('undo:request')).payload).toMatchObject({ requestedBy: table.players[1]!.id, targetSeq: 1 });
    expect(await a.request('undo:request')).toEqual({ ok: false, code: 'UNDO_PENDING' });
    await a.request('undo:vote', { approve: true });
    expect((await a.game()).seq).toBe(2);
    expect((await a.room()).undo).toMatchObject({ pending: [table.players[2]!.id] });
    await h.request('undo:vote', { approve: true });

    for (const [i, socket] of table.sockets.entries()) {
      expect(await socket.game()).toMatchObject({ seq: 1, reason: 'undo', view: snapshots[i] });
    }
    expect(await app.ctx.repos.listActions(table.matchId)).toEqual(firstAction);
    expect((await a.waitFor('undo:result')).payload).toEqual({ approved: true, reason: 'voted', seq: 1 });

    await playTurn(table);
    expect((await app.ctx.repos.listActions(table.matchId)).map((x) => x.seq)).toEqual([1, 2]);
  });

  it('drop the vote on a veto or when play continues', async () => {
    const [a, g] = table.sockets as [Socket, Socket];
    expect(await a.request('undo:request')).toEqual({ ok: false, code: 'NOTHING_TO_UNDO' });
    await playTurn(table);
    await a.request('undo:request');
    await g.request('undo:vote', { approve: false });
    expect((await a.waitFor('undo:result')).payload).toEqual({ approved: false, reason: 'voted', seq: 1 });

    await a.request('undo:request');
    await playTurn(table);
    expect((await a.game()).seq).toBe(2);
    expect((await a.waitFor('undo:result')).payload.reason).toBe('superseded');
    expect(await g.request('undo:vote', { approve: true })).toEqual({ ok: false, code: 'NO_UNDO_PENDING' });
  });

  it('undo immediately when no opponent is connected', async () => {
    const [a, g, h] = table.sockets as [Socket, Socket, Socket];
    await playTurn(table);
    await g.close();
    await h.close();
    await expect
      .poll(async () => (await a.room()).seats.filter((s) => s.connected).length)
      .toBe(1);
    await a.request('undo:request');
    expect((await a.game()).seq).toBe(0);
    expect(await app.ctx.repos.listActions(table.matchId)).toEqual([]);
  });

  it('pause and resume', async () => {
    const [a, g] = table.sockets as [Socket, Socket];
    const card = (await a.game()).view.hand![0]!;
    expect(await g.request('game:pause')).toEqual({ ok: true });
    expect(await a.game()).toMatchObject({ status: 'paused', hints: null });
    expect((await app.ctx.repos.findRoom(table.room.id))!.status).toBe('paused');
    const action = { action: { type: 'play', card } };
    expect(await a.request('game:action', action)).toEqual({ ok: false, code: 'GAME_PAUSED' });
    expect(await a.request('game:pause')).toEqual({ ok: false, code: 'INVALID_ROOM_STATUS' });
    expect(await a.request('game:resume')).toEqual({ ok: true });
    expect(await a.request('game:action', action)).toEqual({ ok: true });
  });

  it('count casual games for accounts without touching Elo or ranked numbers', async () => {
    await playToEnd(table);
    expect(await statsOf(table.players[0]!.id)).toMatchObject({
      casualPlayed: 1,
      rankedPlayed: 0,
      eloRating: 1200,
      bestScore: null,
    });
    expect(await statsOf(table.players[1]!.id)).toBeUndefined();
  });
});

describe('updateElo', () => {
  it('matches the standard two-player formula', () => {
    const even = updateElo([{ playerId: 'a', rank: 1 }, { playerId: 'b', rank: 2 }], new Map());
    expect([...even.values()]).toEqual([1216, 1184]);
    const upset = updateElo(
      [{ playerId: 'low', rank: 1 }, { playerId: 'high', rank: 2 }],
      new Map([['low', 1200], ['high', 1600]]),
    );
    expect([...upset.values()]).toEqual([1229, 1571]);
  });

  it('handles ties and multiplayer fields', () => {
    const tie = updateElo([{ playerId: 'a', rank: 1 }, { playerId: 'b', rank: 1 }], new Map());
    expect([...tie.values()]).toEqual([1200, 1200]);
    const four = updateElo([1, 2, 3, 4].map((rank) => ({ playerId: `p${rank}`, rank })), new Map());
    expect([...four.values()]).toEqual([1216, 1205, 1195, 1184]);
  });
});

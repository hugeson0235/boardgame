import { importReplayJson, reconstructAt } from '@boardgame/platform-core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../src/registry.js';
import {
  Browser,
  createGuest,
  playToEnd,
  playTurn,
  registerUser,
  startApp,
  startGame,
} from './helpers/harness.js';
import { GAME_ID, secretHandGame } from './helpers/secret-hand-game.js';

let app: FastifyInstance;
let anonymous: Browser;
beforeEach(async () => {
  app = await startApp();
  anonymous = new Browser(app);
});
afterEach(async () => {
  await app.close();
});

const accounts = (...names: string[]) => Promise.all(names.map((n) => registerUser(app, n)));

describe('replays', () => {
  it('reconstruct the exact final state of a finished match', async () => {
    const table = await startGame(await accounts('ann', 'bob'), { mode: 'ranked' });
    await playToEnd(table);
    const live = await table.sockets[0]!.game();

    const response = await anonymous.get(`/api/matches/${table.matchId}/replay`);
    expect(response.status).toBe(200);
    const doc = importReplayJson(JSON.stringify(response.body));
    expect(doc.actions).toHaveLength(live.seq);
    const { state } = reconstructAt(secretHandGame, doc as never, doc.actions.length);
    expect(secretHandGame.projectState(state, { kind: 'player', playerId: table.players[0]!.id })).toEqual(live.view);
    expect(secretHandGame.getResults(state)).toEqual(live.results);
  });

  it('are locked for ranked matches in progress, and the seed is not exposed elsewhere', async () => {
    const table = await startGame(await accounts('ann', 'bob'), { mode: 'ranked' });
    await playTurn(table);
    const response = await table.players[0]!.get(`/api/matches/${table.matchId}/replay`);
    expect([response.status, response.body.error.code]).toEqual([403, 'REPLAY_LOCKED']);
    const { seed } = (await app.ctx.repos.findMatch(table.matchId))!;
    for (const url of [`/api/matches/${table.matchId}`, '/api/matches?status=all', '/api/rooms', `/api/rooms/${table.room.id}`]) {
      const body = JSON.stringify((await anonymous.get(url)).body);
      expect(body).toContain(table.matchId);
      expect(body).not.toContain(seed);
    }
  });

  it('export a casual match in progress to its players only', async () => {
    const [ann] = await accounts('ann');
    const table = await startGame([ann!, await createGuest(app, 'gus')], { mode: 'casual' });
    await playTurn(table);
    const url = `/api/matches/${table.matchId}/replay`;
    expect((await table.players[1]!.get(url)).body.actions).toHaveLength(1);
    expect((await anonymous.get(url)).status).toBe(403);
    expect((await (await createGuest(app, 'sue')).get(url)).body.error.code).toBe('REPLAY_PLAYERS_ONLY');
  });

  it('return 404 for unknown matches', async () => {
    expect((await anonymous.get('/api/matches/nope/replay')).status).toBe(404);
    expect((await anonymous.get('/api/matches/nope')).status).toBe(404);
  });
});

describe('history, leaderboard and user stats', () => {
  it('aggregate finished matches', async () => {
    const [ann, bob, cat] = await accounts('ann', 'bob', 'cat');
    const played = [];
    for (const [players, mode] of [
      [[ann!, bob!], 'ranked'],
      [[bob!, ann!], 'ranked'],
      [[ann!, cat!], 'casual'],
    ] as const) {
      const table = await startGame([...players], { mode, variant: 'short' });
      await playToEnd(table);
      played.push(table.matchId);
    }
    await startGame([ann!, cat!], { mode: 'casual' });

    const list = async (query: string) => (await anonymous.get(`/api/matches?${query}`)).body;
    expect(await list(`gameId=${GAME_ID}`)).toMatchObject({ total: 3, page: 1, limit: 20 });
    expect((await list('mode=ranked')).total).toBe(2);
    expect((await list(`userId=${cat!.id}`)).matches.map((m: { id: string }) => m.id)).toEqual([played[2]]);
    expect((await list('status=playing')).total).toBe(1);
    expect((await list('gameId=other')).total).toBe(0);
    const pages = [await list('limit=2'), await list('limit=2&page=2')];
    expect(pages.flatMap((p) => p.matches.map((m: { id: string }) => m.id)).sort()).toEqual([...played].sort());
    expect((await anonymous.get('/api/matches?limit=0')).status).toBe(400);

    const { match } = (await anonymous.get(`/api/matches/${played[0]}`)).body;
    expect(match.finalScores).toHaveLength(2);
    expect(match.winnerIds).toEqual(
      match.finalScores.filter((s: { rank: number }) => s.rank === 1).map((s: { playerId: string }) => s.playerId),
    );

    const { entries } = (await anonymous.get(`/api/leaderboard?gameId=${GAME_ID}`)).body;
    expect(entries.map((e: { userId: string }) => e.userId).sort()).toEqual([ann!.id, bob!.id].sort());
    expect(entries.map((e: { rank: number }) => e.rank)).toEqual([1, 2]);
    expect(entries[0].eloRating).toBeGreaterThanOrEqual(entries[1].eloRating);
    expect(entries.every((e: { rankedPlayed: number }) => e.rankedPlayed === 2)).toBe(true);
    expect(JSON.stringify(entries)).not.toContain('@example.com');

    const profile = (await anonymous.get(`/api/users/${ann!.id}/stats`)).body;
    const ranked = (await list(`userId=${ann!.id}&mode=ranked`)).matches;
    const wins = ranked.filter((m: { winnerIds: string[] }) => m.winnerIds.includes(ann!.id)).length;
    expect(profile.stats).toMatchObject([
      { gameId: GAME_ID, rankedPlayed: 2, rankedWins: wins, winRate: wins / 2, casualPlayed: 1 },
    ]);
    expect(profile.recentMatches).toHaveLength(3);
    expect(profile.user).not.toHaveProperty('email');
    expect((await anonymous.get('/api/users/nope/stats')).status).toBe(404);
  });
});

describe('default registry', () => {
  it('builds whether or not the Brass engine is available yet', () => {
    const ids = createDefaultRegistry().listMetadata().map((game) => game.id);
    expect(['', 'brass-birmingham']).toContain(ids.join());
  });
});

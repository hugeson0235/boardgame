import {
  BRASS_BIRMINGHAM_GAME_ID,
  brassBirminghamGame,
  type BrassLegalHints,
  type PublicBrassView,
} from '@boardgame/game-brass-birmingham';
import { reconstructAt } from '@boardgame/platform-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../src/registry.js';
import { Browser, createGuest, registerUser, Socket, startApp } from './helpers/harness.js';

describe('Server + Brass: Birmingham full integration', () => {
  const closers: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (closers.length > 0) await closers.pop()!();
  });

  it('runs a real Brass: Birmingham casual match over WS with strict hand redaction, spectator isolation, undo voting, and replay reconstruction', async () => {
    const app = await startApp({ registry: createDefaultRegistry() });
    closers.push(() => app.close());

    const gamesRes = await new Browser(app).get('/api/games');
    expect(gamesRes.status).toBe(200);
    expect(gamesRes.body.games.map((g: { id: string }) => g.id)).toContain(BRASS_BIRMINGHAM_GAME_ID);

    const alice = await registerUser(app, 'alice');
    const bob = await registerUser(app, 'bob');
    const viewer = await createGuest(app, 'Spectator');

    const created = await alice.post('/api/rooms', {
      gameId: BRASS_BIRMINGHAM_GAME_ID,
      mode: 'casual',
      variant: 'standard',
      maxPlayers: 2,
    });
    expect(created.status).toBe(201);
    const roomId = created.body.room.id as string;
    const code = created.body.room.code as string;

    expect((await bob.post(`/api/rooms/join/${code}`)).status).toBe(200);

    const sAlice = await Socket.open(alice, roomId);
    const sBob = await Socket.open(bob, roomId);
    const sSpec = await Socket.open(viewer, roomId, '?role=spectator');
    closers.push(() => sAlice.close(), () => sBob.close(), () => sSpec.close());

    expect((await sBob.request('seat:update', { ready: true })).ok).toBe(true);
    expect((await sAlice.request('game:start')).ok).toBe(true);

    const gAlice = await sAlice.game();
    const gBob = await sBob.game();
    const gSpec = await sSpec.game();

    const vAlice = gAlice.view as unknown as PublicBrassView;
    const vBob = gBob.view as unknown as PublicBrassView;
    const vSpec = gSpec.view as unknown as PublicBrassView;

    // Verify 2P Brass setup invariants
    expect(vAlice.era).toBe('canal');
    expect(vAlice.round).toBe(1);
    expect(vAlice.drawDeckCount).toBe(22); // 40 - 2*(8+1) = 22
    expect(vAlice.wildLocationCount).toBe(4);
    expect(vAlice.wildIndustryCount).toBe(4);

    // Strict per-socket hand redaction
    const aliceSelf = vAlice.players.find((p) => p.id === alice.id)!;
    const aliceSeesBob = vAlice.players.find((p) => p.id === bob.id)!;
    expect(aliceSelf.hand).toHaveLength(8);
    expect(aliceSeesBob.hand).toBeUndefined();
    expect(aliceSeesBob.handCount).toBe(8);
    expect(aliceSelf.discardPile[0]).toEqual({ isFaceDown: true });

    const bobSelf = vBob.players.find((p) => p.id === bob.id)!;
    const bobSeesAlice = vBob.players.find((p) => p.id === alice.id)!;
    expect(bobSelf.hand).toHaveLength(8);
    expect(bobSeesAlice.hand).toBeUndefined();

    // Spectator sees ZERO hands and ZERO hints
    for (const p of vSpec.players) {
      expect(p.hand).toBeUndefined();
      expect(p.handCount).toBe(8);
    }
    expect(gSpec.hints).toBeNull();

    // Confirm acting player gets hints and non-acting player does NOT
    const actingId = gAlice.currentPlayerIds[0]!;
    const actingSocket = actingId === alice.id ? sAlice : sBob;
    const otherSocket = actingId === alice.id ? sBob : sAlice;
    const actingGame = actingId === alice.id ? gAlice : gBob;
    const otherGame = actingId === alice.id ? gBob : gAlice;

    expect(actingGame.hints).not.toBeNull();
    expect(otherGame.hints).toBeNull();
    const hints = actingGame.hints as BrassLegalHints;
    expect(hints.actions).toContain('loan');
    expect(hints.actions).toContain('network');

    // Perform a Loan action (Canal Round 1 = 1 action per player!)
    const actingView = actingGame.view as unknown as PublicBrassView;
    const firstCard = actingView.players.find((p) => p.id === actingId)!.hand![0]!;
    const loanReply = await actingSocket.request('game:action', {
      action: { type: 'loan', cardId: firstCard.id },
      expectedSeq: 0,
    });
    expect(loanReply).toEqual({ ok: true });

    const afterLoan = await actingSocket.game();
    expect(afterLoan.seq).toBe(1);
    const afterView = afterLoan.view as unknown as PublicBrassView;
    const actingAfter = afterView.players.find((p) => p.id === actingId)!;
    expect(actingAfter.money).toBe(47); // £17 + £30 loan
    expect(actingAfter.incomeSpace).toBe(7); // 10 (level 0) -> 7 (level -3)
    expect(actingAfter.hand).toHaveLength(8); // Refilled 1 card after 1-action Round 1 turn

    // Verify Spectator and opponent raw WS frames NEVER contain unplayed secret hand card IDs
    const actingInitial = actingId === alice.id ? aliceSelf : bobSelf;
    const nonActingInitial = actingId === alice.id ? bobSelf : aliceSelf;
    const stillHiddenActingCard = actingInitial.hand![1]!.id;
    const stillHiddenOtherCard = nonActingInitial.hand![0]!.id;
    expect(sSpec.frames.join('\n')).not.toContain(stillHiddenActingCard);
    expect(sSpec.frames.join('\n')).not.toContain(stillHiddenOtherCard);
    expect(otherSocket.frames.join('\n')).not.toContain(stillHiddenActingCard);

    // Casual Undo Vote rolls back seq 1 -> 0 cleanly
    expect((await actingSocket.request('undo:request')).ok).toBe(true);
    expect((await otherSocket.request('undo:vote', { approve: true })).ok).toBe(true);
    const afterUndo = await actingSocket.game();
    expect(afterUndo.seq).toBe(0);
    const undonePlayer = (afterUndo.view as unknown as PublicBrassView).players.find((p) => p.id === actingId)!;
    expect(undonePlayer.money).toBe(17);
    expect(undonePlayer.incomeSpace).toBe(10);

    // Re-apply Loan and verify replay export reconstructs exact state via platform-core
    expect(
      await actingSocket.request('game:action', {
        action: { type: 'loan', cardId: firstCard.id },
        expectedSeq: 0,
      }),
    ).toEqual({ ok: true });

    const matchId = afterLoan.matchId;
    const replayRes = await alice.get(`/api/matches/${matchId}/replay`);
    expect(replayRes.status).toBe(200);
    const reconstructed = reconstructAt(brassBirminghamGame, replayRes.body, 1);
    expect(reconstructed.state.players.find((p) => p.id === actingId)!.money).toBe(47);

    // Spectator cannot peek in-progress casual replay (contains RNG seed)
    const specReplay = await viewer.get(`/api/matches/${matchId}/replay`);
    expect(specReplay.status).toBe(403);
  });

  it('enforces ranked Brass room constraints (rejects guests & rejects undo)', async () => {
    const app = await startApp({ registry: createDefaultRegistry() });
    closers.push(() => app.close());

    const alice = await registerUser(app, 'ranked_a');
    const bob = await registerUser(app, 'ranked_b');
    const guest = await createGuest(app, 'GuestRanked');

    const created = await alice.post('/api/rooms', {
      gameId: BRASS_BIRMINGHAM_GAME_ID,
      mode: 'ranked',
      variant: 'introductory',
      maxPlayers: 2,
    });
    expect(created.status).toBe(201);
    const roomId = created.body.room.id as string;
    const code = created.body.room.code as string;

    const guestJoin = await guest.post(`/api/rooms/join/${code}`);
    expect(guestJoin.status).toBe(403);
    expect(guestJoin.body.error.code).toBe('RANKED_REQUIRES_ACCOUNT');

    expect((await bob.post(`/api/rooms/join/${code}`)).status).toBe(200);
    const sAlice = await Socket.open(alice, roomId);
    const sBob = await Socket.open(bob, roomId);
    closers.push(() => sAlice.close(), () => sBob.close());

    expect((await sBob.request('seat:update', { ready: true })).ok).toBe(true);
    expect((await sAlice.request('game:start')).ok).toBe(true);

    const gAlice = await sAlice.game();
    const actingId = gAlice.currentPlayerIds[0]!;
    const actingSocket = actingId === alice.id ? sAlice : sBob;
    const actingView = (await actingSocket.game()).view as unknown as PublicBrassView;
    const card = actingView.players.find((p) => p.id === actingId)!.hand![0]!;

    expect(
      await actingSocket.request('game:action', {
        action: { type: 'pass', cardId: card.id },
      }),
    ).toEqual({ ok: true });

    const undoRes = await actingSocket.request('undo:request');
    expect(undoRes).toEqual({ ok: false, code: 'UNDO_FORBIDDEN_IN_RANKED' });

    // Logout immediately revokes & closes Alice's active WS connection
    expect((await alice.post('/api/auth/logout')).status).toBe(200);
    // Subsequent WS upgrade with cleared cookie is rejected
    await expect(Socket.open(alice, roomId)).rejects.toThrow(/401/);
  });
});

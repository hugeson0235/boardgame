import { describe, expect, it } from 'vitest';
import {
  MAIN_DECK, applyAction, brassBirminghamGame, createInitialState, getCurrentPlayerIds, getResults,
} from '../src/index.js';
import { card, config, current, fixture, lastCard, lastTurn, links, pass, reject, tile } from './helpers.js';

describe('round order and collection', () => {
  it('stably orders equal spenders by their previous positions, clears spending and collects once', () => {
    const s = fixture('canal', 4);
    s.turnOrder = ['p4', 'p2', 'p3', 'p1'];
    lastTurn(s);
    s.players.forEach((p, i) => {
      p.spent = [3, 8, 3, 8][i]!;
      p.incomeSpace = [0, 10, 31, 99][i]!;
    });
    const next = pass(s);
    expect(next.turnOrder).toEqual(['p3', 'p1', 'p4', 'p2']);
    expect(next.players.map(p => p.spent)).toEqual([0, 0, 0, 0]);
    expect(next.players.map(p => p.money)).toEqual([90, 17, 28, 47]);
    expect(next).toMatchObject({ round: 3, currentPlayerIndex: 0, actionsRemaining: 2 });
  });

  it.each([[2, 10, 40], [3, 9, 54], [4, 8, 64]] as const)(
    'runs the full %iP game with the correct number of actions and cards in each era', (n, rounds, deck) => {
      let s = createInitialState(config(n), 'all-pass');
      const initial = s.players.map(p => p.discardPile[0]!.card.id);
      let total = 0;
      for (const era of ['canal', 'rail'] as const) {
        for (let round = 1; round <= rounds; round++) {
          const order = [...s.turnOrder];
          for (const id of order) {
            const actions = era === 'canal' && round === 1 ? 1 : 2;
            for (let a = actions; a > 0; a--) {
              expect(s).toMatchObject({ era, round, actionsRemaining: a });
              expect(getCurrentPlayerIds(s)).toEqual([id]);
              s = applyAction(s, id, { type: 'pass', cardId: card(s) }).state;
              total++;
            }
          }
          if (round === rounds && era === 'canal') {
            expect(s).toMatchObject({ era: 'rail', round: 1, actionsRemaining: 2, gameOver: false });
            const cards = [...s.drawDeck, ...s.players.flatMap(p => p.hand)].map(c => c.id);
            expect(cards).toEqual(expect.arrayContaining(initial));
            expect(cards.sort()).toEqual(MAIN_DECK.filter(c => c.minPlayers <= n).map(c => c.id).sort());
            for (const p of s.players) {
              expect(p.hand).toHaveLength(8);
              expect(p.discardPile).toEqual([]);
            }
          }
        }
      }
      expect(total).toBe(deck * 2 - n);
      expect(s.gameOver).toBe(true);
      expect(s.drawDeck).toEqual([]);
      expect(s.players.every(p => !p.hand.length)).toBe(true);
      expect(getCurrentPlayerIds(s)).toEqual([]);
      expect(brassBirminghamGame.isGameOver(s)).toBe(true);
      expect(getResults(s).every(p => p.rank === 1)).toBe(true);
      reject(s, { type: 'pass', cardId: 'none' }, 'GAME_OVER', 'p1');
    });

  it('restores all main cards even when players used Scout and both wilds', () => {
    let s = createInitialState(config(2), 'scout');
    const p = current(s);
    s = applyAction(s, p.id, { type: 'scout', cardIds: p.hand.slice(0, 3).map(c => c.id) }).state;
    for (let i = 0; i < 40 && s.era === 'canal'; i++) {
      s = applyAction(s, current(s).id, { type: 'pass', cardId: card(s) }).state;
    }
    expect(s.era).toBe('rail');
    expect(s.wildLocationDeck).toHaveLength(4);
    expect(s.wildIndustryDeck).toHaveLength(4);
    expect(s.drawDeck).toHaveLength(24);
    expect(new Set([...s.drawDeck, ...s.players.flatMap(p => p.hand)].map(c => c.id)).size).toBe(40);
  });
});

describe('era scoring, cleanup, winners', () => {
  it('scores before level I removal, collects even final Canal income and carries only higher tiles into Rail', () => {
    const s = fixture('canal', 4);
    lastCard(s);
    s.players[0]!.incomeSpace = 15;
    s.players[1]!.incomeSpace = 6;
    s.players[2]!.mat.cotton = [1, 1, 2];
    for (const m of s.merchants) m.beer = 0;
    tile(s, 'kidderminster', 1, 'cotton', 2, 'p1', { flipped: true });
    tile(s, 'worcester', 0, 'cotton', 1, 'p2', { flipped: true });
    tile(s, 'farm-south', 0, 'brewery', 1, 'p3', { flipped: true });
    tile(s, 'coventry', 0, 'pottery', 1, 'p1', { flipped: true });
    tile(s, 'coalbrookdale', 2, 'coal', 1, 'p3');
    tile(s, 'farm-north', 0, 'brewery', 2, 'p4');
    links(s, 'kidderminster-worcester', 'derby-nottingham');
    const next = pass(s);
    expect(next.players[0]).toMatchObject({ money: 103, vp: 15 });
    expect(next.players[1]).toMatchObject({ money: 13, vp: 12, breakdown: { canalLinks: 7, canalIndustries: 5 } });
    expect(next.players[2]!.vp).toBe(4);
    expect(next.players[2]!.mat.cotton).toEqual([1, 1, 2]);
    expect(next.players[3]!.vp).toBe(0);
    expect(next.boardTiles.map(t => t.id)).toEqual(['kidderminster:1', 'farm-north:0']);
    expect(next.boardTiles[1]!.resources).toBe(1);
    expect(next.links).toEqual([]);
    expect(next.merchants.every(m => m.beer === (m.type === 'blank' ? 0 : 1))).toBe(true);
    expect(next).toMatchObject({ era: 'rail', round: 1, actionsRemaining: 2 });
    expect(next.players[0]!.mat.pottery[0]).toBe(1);
    lastCard(next);
    links(next, 'kidderminster-worcester');
    const done = pass(next);
    expect(done.gameOver).toBe(true);
    expect(done.players[0]).toMatchObject({ money: 103, vp: 20, breakdown: { railIndustries: 5 } });
    expect(done.players[1]).toMatchObject({ money: 13, vp: 14, breakdown: { railLinks: 2 } });
    expect(done.players[2]!.vp).toBe(4);
  });

  it('skips income and shortfalls on final Rail even at extreme income levels', () => {
    const s = fixture('rail');
    lastCard(s);
    Object.assign(s.players[0]!, { incomeSpace: 0, money: 0, vp: 7 });
    s.players[1]!.incomeSpace = 99;
    tile(s, 'coventry', 0, 'pottery', 1);
    const next = pass(s);
    expect(next).toMatchObject({ pendingDecision: null, gameOver: true });
    expect(next.players.map(p => [p.money, p.vp])).toEqual([[0, 7], [17, 0]]);
  });

  it('orders VP then income level then money with shared ranks, ignoring position within an income level', () => {
    const s = fixture('rail', 4);
    s.players.forEach((p, i) => Object.assign(p, {
      vp: [30, 30, 30, 29][i], incomeSpace: [12, 11, 10, 99][i], money: [11, 11, 100, 999][i],
    }));
    expect(getResults(s).map(r => [r.playerId, r.rank])).toEqual([['p1', 1], ['p2', 1], ['p3', 3], ['p4', 4]]);
    s.players[1]!.money++;
    expect(getResults(s)[0]).toMatchObject({ playerId: 'p2', rank: 1, score: 30, tiebreakers: [1, 12] });
    expect(getResults(s)[1]!.rank).toBe(2);
  });
});

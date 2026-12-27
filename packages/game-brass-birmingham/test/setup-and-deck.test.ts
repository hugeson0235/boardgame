import { describe, expect, it } from 'vitest';
import {
  MAIN_DECK, brassBirminghamGame, createInitialState, getCurrentPlayerIds, isConnectedToMerchantIcon, scoreLink,
} from '../src/index.js';
import { config, fixture, give, links, pass, play } from './helpers.js';

describe('deterministic setup', () => {
  it.each([[2, 40, 5, 3], [3, 54, 7, 4], [4, 64, 9, 6]] as const)(
    '%i players receive the scaled deck, personal hidden discard, and merchant barrels', (n, size, spaces, barrels) => {
      const input = config(n);
      const s = brassBirminghamGame.createInitialState(input, 'deal');
      expect(s).toEqual(createInitialState(input, 'deal'));
      expect(s.drawDeck).not.toEqual(createInitialState(input, 'other').drawDeck);
      expect(s).toMatchObject({ round: 1, era: 'canal', actionsRemaining: 1, coalMarket: 13, ironMarket: 8 });
      expect(s.wildLocationDeck).toHaveLength(4);
      expect(s.wildIndustryDeck).toHaveLength(4);
      expect(s.drawDeck).toHaveLength(size - n * 9);
      expect(s.merchants).toHaveLength(spaces);
      expect(s.merchants.filter(m => m.beer === 1)).toHaveLength(barrels);
      expect(s.merchants.every(m => m.beer === (m.type === 'blank' ? 0 : 1))).toBe(true);
      expect(s.turnOrder.slice().sort()).toEqual(input.players.map(p => p.id));
      for (const p of s.players) {
        expect(p).toMatchObject({ money: 17, vp: 0, incomeSpace: 10, spent: 0, discardPile: [{ isFaceDown: true }] });
        expect(p.hand).toHaveLength(8);
      }
      const cards = [...s.drawDeck, ...s.players.flatMap(p => [...p.hand, p.discardPile[0]!.card])];
      expect(cards.map(c => c.id).sort()).toEqual(MAIN_DECK.filter(c => c.minPlayers <= n).map(c => c.id).sort());
      let next = s;
      for (const id of s.turnOrder) {
        expect(getCurrentPlayerIds(next)).toEqual([id]);
        expect(next.actionsRemaining).toBe(1);
        next = pass(next);
        expect(next.players.find(p => p.id === id)!.hand).toHaveLength(8);
      }
      expect(next).toMatchObject({ round: 2, actionsRemaining: 2, turnOrder: s.turnOrder });
    });
  it('varies first seat with seed and does not mutate seat input', () => {
    const input = config(4);
    const first = new Set(Array.from({ length: 64 }, (_, i) => createInitialState(input, String(i)).turnOrder[0]));
    expect(first.size).toBe(4);
    expect(input).toEqual(config(4));
  });
  it.each([1, 5])('rejects %i players', n => {
    expect(() => createInitialState(config(n), 'setup')).toThrow();
  });
  it('rejects duplicate player ids or unknown variants', () => {
    const c = config();
    c.players[1]!.id = 'p1';
    expect(() => createInitialState(c, 'x')).toThrow();
    expect(() => createInitialState({ ...config(), variant: 'x' as never }, 'x')).toThrow();
  });
});

describe('player-count filters never shrink the board', () => {
  it.each([[2, 'leek', 1], [2, 'belper', 1], [3, 'belper', 1]] as const)(
    '%i players can use industry cards in %s', (n, locationId, slotIndex) => {
      const s = fixture('canal', n);
      const result = play(s, { type: 'build', cardId: give(s, 'industry-coal-1'), industry: 'coal', locationId, slotIndex });
      expect(result.boardTiles[0]?.locationId).toBe(locationId);
    });
  it.each([
    [2, 'stoke-on-trent-warrington', 'stoke-on-trent', 'warrington'],
    [2, 'derby-nottingham', 'derby', 'nottingham'],
    [3, 'derby-nottingham', 'derby', 'nottingham'],
  ] as const)('%iP can buy coal and score next to %s with no merchant tile', (n, link, locationId, merchant) => {
    const s = fixture('canal', n);
    links(s, link);
    expect(s.merchants.some(m => m.locationId === merchant)).toBe(false);
    expect(isConnectedToMerchantIcon(s, locationId)).toBe(true);
    expect(scoreLink(s, link)).toBe(2);
    const result = play(s, { type: 'build', cardId: give(s, 'industry-iron-1'), industry: 'iron',
      locationId, slotIndex: locationId === 'derby' ? 2 : 1 });
    expect(result.coalMarket).toBe(12);
  });
});

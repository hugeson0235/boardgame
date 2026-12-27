import { describe, expect, it } from 'vitest';
import { getLegalHints, previewAction, type BrassAction, type Industry } from '../src/index.js';
import { card, fixture, give, pass, play, reject, tile } from './helpers.js';

describe('develop', () => {
  it('spends an iron for each successive tile from the same stack without requiring connectivity', () => {
    const s = fixture();
    const works = tile(s, 'derby', 2, 'iron', 1, 'p2', { resources: 1 });
    const a: BrassAction = { type: 'develop', cardId: card(s), industries: ['coal', 'coal'] };
    expect(previewAction(s, 'p1', a)?.resourceChoices.map(c => c.selected)).toEqual([works, 'market']);
    const next = play(s, a);
    expect(next.players[0]!.mat.coal).toEqual([2, 3, 3, 4, 4]);
    expect(next.players[0]).toMatchObject({ money: 98, spent: 2 });
    expect(next.ironMarket).toBe(7);
    expect(next.boardTiles[0]!.flipped).toBe(true);
    expect(next.players[1]!.incomeSpace).toBe(13);
  });
  it('requires a choice between iron works, rejects a market bypass, and credits the consumed works', () => {
    const s = fixture();
    const own = tile(s, 'derby', 2, 'iron', 2, 'p1', { resources: 1 });
    const other = tile(s, 'dudley', 1, 'iron', 3, 'p2', { resources: 1 });
    const a: BrassAction = { type: 'develop', cardId: card(s), industries: ['iron', 'cotton'] };
    reject(s, a, 'CHOOSE_SOURCE');
    reject(s, { ...a, ironSources: ['market'] }, 'INVALID_SOURCE');
    reject(s, { ...a, ironSources: [own, own] }, 'INVALID_SOURCE');
    const next = play(s, { ...a, ironSources: [other] });
    expect(next.players.map(p => p.incomeSpace)).toEqual([13, 12]);
    expect(next.ironMarket).toEqual(s.ironMarket);
    expect(next.players[0]!.mat.iron).toEqual([2, 3, 4]);
    expect(next.players[0]!.mat.cotton).toHaveLength(10);
  });
  it('uses the final £5 iron before £6 fallback and rolls back both develops if short', () => {
    const s = fixture();
    s.ironMarket = 1;
    const a: BrassAction = { type: 'develop', cardId: card(s), industries: ['cotton', 'brewery'] };
    s.players[0]!.money = 10;
    reject(s, a, 'FUNDS');
    s.players[0]!.money = 11;
    const next = play(s, a);
    expect(next.players[0]!.money).toBe(0);
    expect(next.ironMarket).toBe(0);
    s.ironMarket = 0;
    s.players[0]!.money = 12;
    expect(play(s, a).players[0]!.money).toBe(0);
  });
  it.each([1, 3])('forbids Pottery %i even if it would be the second removal', level => {
    const s = fixture();
    const a: BrassAction = { type: 'develop', cardId: card(s), industries: ['pottery'] };
    s.players[0]!.mat.pottery = [level];
    reject(s, a, 'LIGHTBULB');
    if (level === 3) {
      s.players[0]!.mat.pottery = [2, 3];
      expect(play(s, a).players[0]!.mat.pottery).toEqual([3]);
      reject(s, { ...a, industries: ['pottery', 'pottery'] }, 'LIGHTBULB');
    } else {
      reject(s, { ...a, industries: ['iron', 'pottery'] }, 'LIGHTBULB');
    }
  });
  it('requires one or two valid top tiles', () => {
    const s = fixture();
    const action = (industries: Industry[]): BrassAction => ({ type: 'develop', cardId: card(s), industries });
    reject(s, action([]), 'DEVELOP_COUNT');
    reject(s, action(['coal', 'coal', 'coal']), 'DEVELOP_COUNT');
    s.players[0]!.mat.iron = [4];
    reject(s, action(['iron', 'iron']), 'EMPTY_STACK');
  });
});

describe('loan', () => {
  it.each([[3, 0], [10, 7], [11, 8], [31, 26], [61, 54], [99, 88]])(
    'moves from %i to space %i and receives £30', (space, target) => {
      const s = fixture();
      s.players[0]!.incomeSpace = space;
      const next = play(s, { type: 'loan', cardId: card(s) });
      expect(next.players[0]).toMatchObject({ money: 130, incomeSpace: target, spent: 0 });
    });
  it.each([0, 1, 2])('forbids a loan from space %i', space => {
    const s = fixture();
    s.players[0]!.incomeSpace = space;
    reject(s, { type: 'loan', cardId: card(s) }, 'LOAN_LIMIT');
    expect(getLegalHints(s, 'p1').loan).toBeNull();
  });
});

describe('scout and discards', () => {
  it('spends three normal cards and returns the two wilds to separate stacks on later actions', () => {
    const s = fixture();
    const cardIds = s.players[0]!.hand.slice(0, 3).map(c => c.id);
    const scout = play(s, { type: 'scout', cardIds });
    expect(scout.players[0]!.hand).toHaveLength(7);
    expect(scout.players[0]!.discardPile.slice(1).map(c => c.card.id)).toEqual(cardIds);
    expect(scout.wildLocationDeck).toHaveLength(3);
    expect(scout.wildIndustryDeck).toHaveLength(3);
    expect(scout.actionsRemaining).toBe(1);
    const wilds = scout.players[0]!.hand.slice(-2);
    const passed = play(scout, { type: 'pass', cardId: wilds[0]!.id });
    expect(passed.wildLocationDeck).toHaveLength(4);
    expect(passed.players[0]!.discardPile).toHaveLength(4);
    const again = pass(pass(passed));
    const loaned = play(again, { type: 'loan', cardId: wilds[1]!.id });
    expect(loaned.wildIndustryDeck).toHaveLength(4);
    expect(loaned.players[0]!.discardPile).toHaveLength(4);
  });
  it.each(['wild-industry-1', 'wild-location-1'])('blocks scout when holding %s even if selecting three other cards', id => {
    const s = fixture();
    give(s, id);
    reject(s, { type: 'scout', cardIds: s.players[0]!.hand.slice(1, 4).map(c => c.id) }, 'SCOUT_WILD');
  });
  it('rejects duplicates, too few cards, and empty wild stacks', () => {
    const s = fixture();
    const cardIds = s.players[0]!.hand.slice(0, 3).map(c => c.id);
    reject(s, { type: 'scout', cardIds: Array(3).fill(card(s)) }, 'CARD');
    reject(s, { type: 'scout', cardIds: cardIds.slice(0, 2) }, 'SCOUT_CARDS');
    for (const k of ['wildLocationDeck', 'wildIndustryDeck'] as const) {
      reject({ ...s, [k]: [] }, { type: 'scout', cardIds }, 'WILD_EMPTY');
    }
    s.players[0]!.hand.length = 2;
    reject(s, { type: 'scout', cardIds }, 'SCOUT_CARDS');
  });
  it('discards on Pass without draw until end of turn, and refills only as far as the deck lasts', () => {
    const s = fixture();
    s.drawDeck.length = 1;
    const first = pass(s);
    expect(first.players[0]!.hand).toHaveLength(7);
    expect(first.players[0]!.discardPile[1]).toEqual({ card: s.players[0]!.hand[0], isFaceDown: false });
    expect(first.drawDeck).toHaveLength(1);
    const second = pass(first);
    expect(second.players[0]!.hand).toHaveLength(7);
    expect(second.drawDeck).toHaveLength(0);
    expect(second.players[0]!.money).toBe(s.players[0]!.money);
  });
  it('rejects absent/foreign cards, wrong turn and unsupported action shapes', () => {
    const s = fixture();
    reject(s, { type: 'pass', cardId: s.players[1]!.hand[0]!.id }, 'CARD');
    reject(s, { type: 'pass', cardId: card(s) }, 'NOT_YOUR_TURN', 'p2');
    reject(s, { type: 'gloucester_develop', industry: null }, 'NO_DECISION');
    for (const invalid of [null, {}, 'pass', { type: 'other' }, { type: 'pass' }, { type: 'scout', cardIds: null }]) {
      reject(s, invalid as BrassAction);
    }
  });
});

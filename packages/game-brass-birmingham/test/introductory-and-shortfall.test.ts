import { describe, expect, it } from 'vitest';
import { getCurrentPlayerIds, getLegalHints } from '../src/index.js';
import { card, fixture, lastCard, lastTurn, links, pass, play, reject, tile } from './helpers.js';

describe('introductory Canal-only scoring', () => {
  it.each([[3, 0], [4, 1], [59, 14], [60, 15], [180, 15]])('scores £%i as %i VP with a cap', (money, points) => {
    const s = fixture();
    s.variant = 'introductory';
    s.players[0]!.money = money;
    lastCard(s);
    const done = pass(s);
    expect(done).toMatchObject({ gameOver: true, era: 'canal' });
    expect(done.players[0]!.vp).toBe(points);
  });
  it('scores flipped L2+ twice, L1 and links once, adds signed income and skips final cash collection', () => {
    const s = fixture();
    s.variant = 'introductory';
    lastCard(s);
    Object.assign(s.players[0]!, { money: 0, incomeSpace: 7 });
    Object.assign(s.players[1]!, { money: 8, incomeSpace: 31 });
    tile(s, 'worcester', 0, 'cotton', 2, 'p1', { flipped: true });
    tile(s, 'coventry', 0, 'pottery', 1, 'p1', { flipped: true });
    tile(s, 'stafford', 1, 'pottery', 3, 'p2');
    links(s, 'gloucester-worcester');
    const next = pass(s);
    expect(next.players[0]).toMatchObject({
      money: 0, vp: 17, breakdown: { canalIndustries: 15, introductoryIncome: -3, introductoryIndustries: 5 },
    });
    expect(next.players[1]).toMatchObject({
      money: 8, vp: 17, breakdown: { canalLinks: 4, introductoryCash: 2, introductoryIncome: 11 },
    });
    expect(next.pendingDecision).toBeNull();
    expect(next.links).toEqual([]);
  });
});

describe('negative income', () => {
  it('forces half-price sales only until the bill is covered and carries change forward', () => {
    const s = fixture();
    lastTurn(s);
    Object.assign(s.players[0]!, { money: 1, incomeSpace: 4, vp: 9 });
    const first = tile(s, 'cannock', 1, 'coal', 1);
    const second = tile(s, 'worcester', 0, 'cotton', 1, 'p1', { flipped: true });
    const third = tile(s, 'farm-south', 0, 'brewery', 1);
    const foreign = tile(s, 'coventry', 0, 'pottery', 1, 'p2');
    const pending = pass(s);
    expect(pending.pendingDecision).toEqual({ type: 'shortfall', playerId: 'p1', amountOwed: 6 });
    expect(getCurrentPlayerIds(pending)).toEqual(['p1']);
    expect(getLegalHints(pending, 'p1').shortfallTileIds).toEqual([first, second, third]);
    reject(pending, { type: 'loan', cardId: card(pending) }, 'PENDING');
    reject(pending, { type: 'sell_shortfall_tile', tileId: foreign }, 'SHORTFALL_TILE');
    reject(pending, { type: 'sell_shortfall_tile', tileId: first }, 'NOT_YOUR_TURN', 'p2');
    const again = play(pending, { type: 'sell_shortfall_tile', tileId: first });
    expect(again.players[0]!.money).toBe(3);
    expect(again.pendingDecision).toEqual(pending.pendingDecision);
    expect(again.players[0]!.incomeSpace).toBe(4);
    const done = play(again, { type: 'sell_shortfall_tile', tileId: second });
    expect(done.pendingDecision).toBeNull();
    expect(done.players[0]).toMatchObject({ money: 3, vp: 9 });
    expect(done.boardTiles.map(t => t.id)).toEqual([third, foreign]);
    expect(done).toMatchObject({ round: 3, actionsRemaining: 2 });
    reject(done, { type: 'sell_shortfall_tile', tileId: third }, 'NO_DECISION');
  });
  it('stops exactly at the amount owed', () => {
    const s = fixture();
    lastTurn(s);
    Object.assign(s.players[0]!, { money: 0, incomeSpace: 8 });
    const id = tile(s, 'cannock', 1, 'coal', 1);
    const other = tile(s, 'farm-south', 0, 'brewery', 1);
    const next = play(pass(s), { type: 'sell_shortfall_tile', tileId: id });
    expect(next.pendingDecision).toBeNull();
    expect(next.players[0]!.money).toBe(0);
    expect(next.boardTiles[0]!.id).toBe(other);
  });
  it.each([[2, 0], [13, 6]])('converts an unpayable £7 balance against %i VP, clamping at zero', (vp, expected) => {
    const s = fixture();
    lastTurn(s);
    Object.assign(s.players[0]!, { money: 3, incomeSpace: 0, vp });
    const next = pass(s);
    expect(next.players[0]).toMatchObject({ money: 0, vp: expected });
    expect(next.pendingDecision).toBeNull();
  });
  it('loses only the unpaid remainder once even if the last sold tile is worth £0', () => {
    const s = fixture();
    lastTurn(s);
    Object.assign(s.players[0]!, { money: 2, incomeSpace: 5, vp: 10 });
    const id = tile(s, 'coventry', 0, 'pottery', 2);
    const next = play(pass(s), { type: 'sell_shortfall_tile', tileId: id });
    expect(next.players[0]).toMatchObject({ money: 0, vp: 7, breakdown: { shortfall: -3 } });
    expect(next.pendingDecision).toBeNull();
  });
  it('resumes two debtors without re-paying a prior seat or advancing the round early', () => {
    const s = fixture('rail', 4);
    lastTurn(s);
    s.players[0]!.incomeSpace = 25;
    s.players[3]!.incomeSpace = 31;
    for (const p of s.players.slice(1, 3)) Object.assign(p, { money: 0, incomeSpace: 9 });
    const x = tile(s, 'worcester', 0, 'cotton', 2, 'p2');
    const y = tile(s, 'worcester', 1, 'cotton', 2, 'p3');
    const first = pass(s);
    expect(getCurrentPlayerIds(first)).toEqual(['p2']);
    const second = play(first, { type: 'sell_shortfall_tile', tileId: x });
    expect(getCurrentPlayerIds(second)).toEqual(['p3']);
    expect(second.round).toBe(2);
    const next = play(second, { type: 'sell_shortfall_tile', tileId: y });
    expect(next.players.map(p => p.money)).toEqual([108, 6, 6, 28]);
    expect(next.round).toBe(3);
    expect(getCurrentPlayerIds(next)).toEqual(['p1']);
  });
  it('resolves final Canal debt before scoring or clearing the era', () => {
    const s = fixture();
    lastCard(s);
    Object.assign(s.players[0]!, { money: 0, incomeSpace: 9 });
    const id = tile(s, 'worcester', 0, 'cotton', 2, 'p1', { flipped: true });
    links(s, 'gloucester-worcester');
    const pending = pass(s);
    expect(pending.era).toBe('canal');
    expect(pending.links).toHaveLength(1);
    const next = play(pending, { type: 'sell_shortfall_tile', tileId: id });
    expect(next.era).toBe('rail');
    expect(next.players.map(p => p.vp)).toEqual([0, 2]);
  });
});

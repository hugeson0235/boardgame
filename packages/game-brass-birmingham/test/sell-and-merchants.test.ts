import { describe, expect, it } from 'vitest';
import {
  INDUSTRIES, beerSources, getCurrentPlayerIds, getLegalHints, previewAction,
  type BrassAction, type BrassState, type Sale,
} from '../src/index.js';
import { card, fixture, links, merchant, play, reject, tile } from './helpers.js';

const sell = (s: BrassState, ...sales: Sale[]): BrassAction => ({ type: 'sell', cardId: card(s), sales });

function gloucester() {
  const s = fixture();
  links(s, 'gloucester-worcester', 'birmingham-worcester', 'birmingham-oxford');
  const first = { tileId: tile(s, 'worcester', 0, 'cotton', 1), merchantId: merchant(s, 'gloucester', 'cotton') };
  const second = { tileId: tile(s, 'birmingham', 0, 'cotton', 2), merchantId: merchant(s, 'oxford') };
  return { s, first, second };
}

describe('selling goods and selecting barrels', () => {
  it.each([3, 7])('Manufacturer %i requires a compatible buyer but no beer and earns no beer bonus', level => {
    const s = fixture('rail');
    const tileId = tile(s, 'birmingham', 1, 'manufacturer', level);
    const merchantId = merchant(s, 'oxford', 'manufacturer');
    const sale = { tileId, merchantId };
    reject(s, sell(s, sale), 'MERCHANT');
    links(s, 'birmingham-oxford');
    reject(s, sell(s, { ...sale, beerSources: [merchantId] }), 'SOURCE_COUNT');
    const next = play(s, sell(s, sale));
    expect(next.boardTiles[0]!.flipped).toBe(true);
    expect(next.players[0]!.incomeSpace).toBe(14);
    expect(next.merchants.find(m => m.id === merchantId)!.beer).toBe(1);
    reject(next, sell(next, sale), 'SELL_TILE');
    merchant(s, 'oxford', 'blank');
    reject(s, sell(s, sale), 'MERCHANT');
    merchant(s, 'oxford', 'pottery');
    reject(s, sell(s, sale), 'MERCHANT');
  });

  it('can mix a disconnected personal brewery with a connected opponent brewery, flipping and crediting each', () => {
    const s = fixture('rail');
    links(s, 'birmingham-oxford', 'birmingham-walsall');
    const tileId = tile(s, 'birmingham', 1, 'manufacturer', 5);
    const own = tile(s, 'farm-south', 0, 'brewery', 3, 'p1', { resources: 1 });
    const other = tile(s, 'walsall', 1, 'brewery', 2, 'p2', { resources: 1 });
    const remote = tile(s, 'farm-north', 0, 'brewery', 3, 'p2');
    const merchantId = merchant(s, 'oxford', 'manufacturer');
    const sale = { tileId, merchantId };
    expect(beerSources(s, 'p1', 'birmingham')).toEqual([own, other]);
    reject(s, sell(s, sale), 'CHOOSE_SOURCE');
    reject(s, sell(s, { ...sale, beerSources: [remote, own] }), 'INVALID_SOURCE');
    reject(s, sell(s, { ...sale, beerSources: [own, own] }), 'INVALID_SOURCE');
    const next = play(s, sell(s, { ...sale, beerSources: [own, other] }));
    expect(next.boardTiles.map(t => t.flipped)).toEqual([true, true, true, false]);
    expect(next.players.map(p => p.incomeSpace)).toEqual([17, 15]);
    expect(next.merchants.find(m => m.id === merchantId)!.beer).toBe(1);
  });

  it('allows two barrels from one brewery, or a mixture with the specific buyer but no adjacent merchant', () => {
    const s = fixture('rail');
    links(s, 'birmingham-coventry', 'birmingham-oxford');
    const tileId = tile(s, 'coventry', 0, 'pottery', 3);
    const brewery = tile(s, 'farm-north', 0, 'brewery', 2);
    const merchantId = merchant(s, 'oxford', 'pottery');
    const otherMerchant = merchant(s, 'oxford', 'any', 1);
    const a = (beerSources: string[]) => sell(s, { tileId, merchantId, beerSources });
    reject(s, a([otherMerchant, brewery]), 'INVALID_SOURCE');
    reject(s, a([merchantId, merchantId]), 'INVALID_SOURCE');
    expect(play(s, a([brewery, brewery])).players[0]!.incomeSpace).toBe(20);
    const mixed = play(s, a([merchantId, brewery]));
    expect(mixed.boardTiles[1]!.resources).toBe(1);
    expect(mixed.players[0]!.incomeSpace).toBe(17);
    expect(mixed.merchants.find(m => m.id === merchantId)!.beer).toBe(0);
    expect(mixed.merchants.find(m => m.id === otherMerchant)!.beer).toBe(1);
  });

  it('rejects an empty sale, non-goods, opponent goods, missing beer and a duplicate sale without partial flips', () => {
    const { s, first } = gloucester();
    const mine = tile(s, 'cannock', 1, 'coal', 1);
    const opponent = tile(s, 'worcester', 1, 'cotton', 1, 'p2');
    reject(s, sell(s), 'SALES');
    for (const tileId of [mine, opponent]) reject(s, sell(s, { ...first, tileId }), 'SELL_TILE');
    reject(s, sell(s, { ...first, gloucesterDevelopIndustry: 'iron' }, first), 'SELL_TILE');
    s.merchants.find(m => m.id === first.merchantId)!.beer = 0;
    reject(s, sell(s, first), 'NO_SOURCE');
  });

  it('resolves a multi-tile chain in order for one card and one action', () => {
    const s = fixture('rail');
    links(s, 'birmingham-oxford', 'birmingham-walsall');
    const merchantId = merchant(s, 'oxford');
    const first = tile(s, 'birmingham', 0, 'cotton', 2);
    const second = tile(s, 'birmingham', 1, 'manufacturer', 5);
    const other = tile(s, 'walsall', 1, 'brewery', 2, 'p2');
    const a = sell(s, { tileId: first, merchantId, beerSources: [merchantId] }, { tileId: second, merchantId });
    const next = play(s, a);
    expect(next.players[0]!.hand).toHaveLength(7);
    expect(next.players[0]!.discardPile).toHaveLength(2);
    expect(next.actionsRemaining).toBe(1);
    expect(next.boardTiles.every(t => t.flipped)).toBe(true);
    expect(next.players.map(p => p.incomeSpace)).toEqual([18, 15]);
    expect(previewAction(s, 'p1', a)?.resourceChoices.map(c => c.selected)).toEqual([merchantId, other, other]);
    s.boardTiles[2]!.resources = 1;
    reject(s, a, 'NO_SOURCE');
  });
});

describe('merchant bonuses', () => {
  it.each([
    ['shrewsbury', 'kidderminster', 1, 'coalbrookdale-shrewsbury', 4, 100, 15],
    ['nottingham', 'derby', 0, 'derby-nottingham', 3, 100, 15],
    ['warrington', 'stoke-on-trent', 0, 'stoke-on-trent-warrington', 0, 105, 15],
    ['oxford', 'birmingham', 0, 'birmingham-oxford', 0, 100, 17],
  ] as const)('%s bonus applies on consuming its beer', (city, location, slot, link, vp, money, incomeSpace) => {
    const s = fixture('canal', 4);
    links(s, link);
    if (city === 'shrewsbury') links(s, 'coalbrookdale-kidderminster');
    const tileId = tile(s, location, slot, 'cotton', 1);
    const merchantId = merchant(s, city);
    const next = play(s, sell(s, { tileId, merchantId }));
    expect(next.players[0]).toMatchObject({ money, incomeSpace, vp, spent: 0 });
    expect(next.merchants.find(m => m.id === merchantId)!.beer).toBe(0);
    reject(s, sell(s, { tileId, merchantId, gloucesterDevelopIndustry: 'iron' }), 'GLOUCESTER');
  });

  it('executes an inline Gloucester Develop without spending iron and blocks both lightbulbs', () => {
    const { s, first } = gloucester();
    const next = play(s, sell(s, { ...first, gloucesterDevelopIndustry: 'iron' }));
    expect(next.players[0]!.mat.iron).toEqual([2, 3, 4]);
    expect(next.ironMarket).toBe(s.ironMarket);
    expect(next.pendingDecision).toBeNull();
    for (const level of [1, 3]) {
      s.players[0]!.mat.pottery = [level];
      reject(s, sell(s, { ...first, gloucesterDevelopIndustry: 'pottery' }), 'LIGHTBULB');
    }
  });

  it('pauses between sales and resumes without a second discard or action charge', () => {
    const { s, first, second } = gloucester();
    const pending = play(s, sell(s, first, second));
    expect(pending.pendingDecision).toEqual({ type: 'gloucester-develop', playerId: 'p1', remainingSales: [second] });
    expect(pending.boardTiles.map(t => t.flipped)).toEqual([true, false]);
    expect(pending.players[0]!.hand).toHaveLength(7);
    expect(getCurrentPlayerIds(pending)).toEqual(['p1']);
    const hints = getLegalHints(pending, 'p1');
    expect(hints.actions).toEqual(['gloucester_develop']);
    expect(hints.developableIndustries).not.toContain('pottery');
    expect(hints.canSkipDevelop).toBe(false);
    reject(pending, { type: 'pass', cardId: card(pending) }, 'PENDING');
    reject(pending, { type: 'gloucester_develop', industry: null }, 'DEVELOP_REQUIRED');
    reject(pending, { type: 'gloucester_develop', industry: 'pottery' }, 'LIGHTBULB');
    const next = play(pending, { type: 'gloucester_develop', industry: 'coal' });
    const inline = play(s, sell(s, { ...first, gloucesterDevelopIndustry: 'coal' }, second));
    expect(next).toEqual(inline);
    expect(next.players[0]!.incomeSpace).toBe(21);
    expect(next.players[0]!.hand).toHaveLength(7);
    expect(next.actionsRemaining).toBe(1);
    expect(next.pendingDecision).toBeNull();
  });

  it('allows skipping only when the remaining mat contains nothing developable', () => {
    const { s, first } = gloucester();
    for (const i of INDUSTRIES) s.players[0]!.mat[i] = i === 'pottery' ? [1, 2, 3] : [];
    const pending = play(s, sell(s, first));
    expect(getLegalHints(pending, 'p1').canSkipDevelop).toBe(true);
    expect(play(pending, { type: 'gloucester_develop', industry: null }).pendingDecision).toBeNull();
  });

  it('preflights a whole sale chain before the first Gloucester pause', () => {
    const { s, first, second } = gloucester();
    reject(s, sell(s, first, first), 'SELL_TILE');
    reject(s, sell(s, first, { ...second, merchantId: 'invalid' }), 'MERCHANT');
    reject(s, sell(s, first, { ...second, beerSources: [first.merchantId] }), 'INVALID_SOURCE');
  });

  it('protects the last legal choice for a later inline develop and supports two interactive bonuses', () => {
    const { s, first, second } = gloucester();
    s.players[0]!.mat.iron = [4];
    second.merchantId = merchant(s, 'gloucester', 'any', 1);
    const pending = play(s, sell(s, first, { ...second, gloucesterDevelopIndustry: 'iron' }));
    expect(getLegalHints(pending, 'p1').developableIndustries).not.toContain('iron');
    reject(pending, { type: 'gloucester_develop', industry: 'iron' }, 'EMPTY_STACK');
    const twice = play(s, sell(s, first, second));
    const once = play(twice, { type: 'gloucester_develop', industry: 'coal' });
    expect(once.pendingDecision?.type).toBe('gloucester-develop');
    const next = play(once, { type: 'gloucester_develop', industry: 'iron' });
    expect(next.players[0]!.mat.iron).toEqual([]);
    expect(next.actionsRemaining).toBe(1);
  });
});

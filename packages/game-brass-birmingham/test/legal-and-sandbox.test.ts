import { describe, expect, it } from 'vitest';
import {
  LINKS, applySandboxPatch, getLegalHints, previewAction, validateAction,
  type ActionPreview, type BrassState, type SandboxPatch,
} from '../src/index.js';
import { card, fixture, give, links, merchant, tile } from './helpers.js';

function sources(preview: ActionPreview, type: 'coal' | 'iron' | 'beer') {
  return preview.resourceChoices.filter(c => c.resource === type).map(c => c.selected);
}

describe('legal hints', () => {
  it('returns nothing for a different seat, unknown id or completed game', () => {
    const s = fixture();
    for (const id of ['p2', 'observer']) {
      expect(getLegalHints(s, id)).toMatchObject({ actions: [], builds: [], networks: [], developments: [], loan: null });
    }
    s.gameOver = true;
    expect(getLegalHints(s, 'p1').actions).toEqual([]);
  });
  it('filters by card, single-icon priority, budget, wilds, network and era', () => {
    const s = fixture();
    const p = s.players[0]!;
    p.mat.manufacturer = [2];
    p.money = 12;
    const city = give(s, 'location-birmingham-1');
    const wild = give(s, 'wild-location-1');
    const brewery = give(s, 'industry-brewery-1');
    s.links.push({ id: 'cannock-farm-north', ownerId: 'p1' });
    const before = structuredClone(s);
    const hints = getLegalHints(s, 'p1');
    expect(s).toEqual(before);
    expect(hints.actions).toEqual(expect.arrayContaining(['pass', 'build', 'develop', 'network', 'loan']));
    expect(hints.actions).not.toContain('scout');
    const birmingham = hints.builds.filter(b => b.cardId === city);
    expect(birmingham.every(b => b.locationId === 'birmingham')).toBe(true);
    expect(birmingham.filter(b => b.industry === 'manufacturer').map(b => b.slotIndex)).toEqual([1, 3]);
    expect(birmingham.find(b => b.industry === 'manufacturer')?.preview.cost).toBe(12);
    expect(hints.builds.filter(b => b.cardId === wild).some(b => b.locationId.includes('farm'))).toBe(false);
    expect(hints.builds.filter(b => b.cardId === brewery).map(b => b.locationId)).toEqual(['farm-north']);
    expect(hints.developableIndustries).not.toContain('pottery');
    expect(hints.developments.some(d => d.industries.join() === 'coal,coal')).toBe(true);
    expect(hints.loan).toMatchObject({ incomeSpaceDelta: -3, moneyDelta: 30, incomeLevelAfter: -3 });
    p.money = 1;
    expect(getLegalHints(s, 'p1')).toMatchObject({ builds: [], networks: [], developments: [] });
  });
  it('reports ambiguous candidates, honors selected prefixes and previews owner income and money effects', () => {
    const s = fixture('rail');
    const p = s.players[0]!;
    p.mat.manufacturer = [3];
    const cardId = give(s, 'location-birmingham-1');
    links(s, 'birmingham-dudley', 'birmingham-coventry', 'birmingham-oxford');
    const mineA = tile(s, 'dudley', 0, 'coal', 2, 'p1', { resources: 1 });
    const mineB = tile(s, 'coventry', 1, 'coal', 2, 'p2');
    const ironA = tile(s, 'derby', 2, 'iron', 2, 'p2');
    const ironB = tile(s, 'coalbrookdale', 1, 'iron', 2, 'p1');
    const hints = getLegalHints(s, 'p1');
    const b = hints.builds.find(b => b.cardId === cardId && b.industry === 'manufacturer')!;
    expect(b.preview).toMatchObject({ cost: 12, moneyDelta: -12, incomeSpaceDelta: 7 });
    expect(b.preview.resourceChoices.map(c => c.sources)).toEqual([[mineA, mineB], [mineB]]);
    expect(hints.developments[0]!.preview.resourceChoices[0]!.sources).toEqual([ironA, ironB]);
    const chosen = previewAction(s, 'p1', { type: 'build', ...b, coalSources: [mineB, mineB] });
    expect(chosen?.incomeSpaceDelta).toBe(0);
    expect(chosen?.resourceChoices[1]?.sources).toEqual([mineA, mineB]);
  });
  it('lists only executable single or ordered double rail paths with indices into LINKS', () => {
    const s = fixture('rail');
    tile(s, 'birmingham', 0, 'cotton', 2);
    tile(s, 'walsall', 1, 'brewery', 2, 'p2');
    const hints = getLegalHints(s, 'p1');
    expect(hints.networkableLinkIndices.map(i => LINKS[i]!.id)).toEqual(['birmingham-oxford']);
    expect(hints.networks.find(n => n.linkIds.join() === 'birmingham-oxford,birmingham-walsall')?.preview.cost).toBe(18);
    for (const n of hints.networks) {
      expect(validateAction(s, 'p1', { type: 'network', cardId: card(s), linkIds: n.linkIds,
        coalSources: sources(n.preview, 'coal'), beerSources: sources(n.preview, 'beer') })).toEqual({ ok: true });
    }
    s.players[0]!.money = 17;
    expect(getLegalHints(s, 'p1').networks.every(n => n.linkIds.length === 1)).toBe(true);
  });
  it('exposes seller-specific beer candidates and recomputes after selecting merchant beer', () => {
    const s = fixture('rail');
    const tileId = tile(s, 'birmingham', 1, 'manufacturer', 5);
    const brewery = tile(s, 'farm-north', 0, 'brewery', 2, 'p1', { resources: 1 });
    tile(s, 'farm-south', 0, 'brewery', 3, 'p2');
    const merchantId = merchant(s, 'oxford', 'manufacturer');
    merchant(s, 'oxford', 'cotton', 1);
    links(s, 'birmingham-oxford');
    const hints = getLegalHints(s, 'p1');
    expect(hints.sellableTiles).toHaveLength(1);
    expect(hints.sellableTiles[0]).toMatchObject({ tileId, merchantId, beerToFlip: 2, beerSources: [brewery, merchantId] });
    const preview = previewAction(s, 'p1', { type: 'sell', cardId: card(s), sales: [{ tileId, merchantId, beerSources: [merchantId] }] });
    expect(preview?.resourceChoices[1]?.sources).toEqual([brewery]);
    expect(preview?.incomeSpaceDelta).toBe(9);
    s.merchants.find(m => m.id === merchantId)!.beer = 0;
    expect(getLegalHints(s, 'p1').sellableTiles).toEqual([]);
  });
  it('every hinted build and Develop has a valid resolution in a populated Rail state', () => {
    const s = fixture('rail', 4);
    give(s, 'wild-industry-1');
    give(s, 'wild-location-1');
    const p = s.players[0]!;
    p.mat = { coal: [2], cotton: [3], brewery: [2], iron: [2], manufacturer: [8], pottery: [3] };
    tile(s, 'coalbrookdale', 1, 'iron', 2, 'p2');
    tile(s, 'derby', 2, 'iron', 2, 'p3');
    tile(s, 'dudley', 0, 'coal', 2, 'p1');
    tile(s, 'coventry', 1, 'coal', 2, 'p4');
    links(s, 'birmingham-oxford', 'birmingham-coventry', 'birmingham-dudley');
    const hints = getLegalHints(s, 'p1');
    expect(hints.builds.length).toBeGreaterThan(10);
    for (const b of hints.builds) {
      expect(validateAction(s, 'p1', { type: 'build', ...b, coalSources: sources(b.preview, 'coal'),
        ironSources: sources(b.preview, 'iron') })).toEqual({ ok: true });
    }
    for (const d of hints.developments) {
      expect(validateAction(s, 'p1', { type: 'develop', cardId: card(s), industries: d.industries,
        ironSources: sources(d.preview, 'iron') })).toEqual({ ok: true });
    }
  });
});

function inventory(s: BrassState) {
  return [...s.drawDeck, ...s.wildLocationDeck, ...s.wildIndustryDeck,
    ...s.players.flatMap(p => [...p.hand, ...p.discardPile.map(d => d.card)])].map(c => c.id).sort();
}
describe('sandbox edits', () => {
  it('edits stats, stacks and markets on detached snapshots', () => {
    const s = fixture();
    const before = structuredClone(s);
    const levels = [4, 2, 3];
    const edited = applySandboxPatch(s, [
      { type: 'player', playerId: 'p1', money: 14, vp: 99, incomeSpace: 90, mat: { iron: levels, pottery: [] } },
      { type: 'markets', coal: 0, iron: 9 },
    ]);
    levels.pop();
    expect(edited.players[0]).toMatchObject({ money: 14, vp: 99, incomeSpace: 90, mat: { iron: [2, 3, 4], pottery: [] } });
    expect(edited).toMatchObject({ coalMarket: 0, ironMarket: 9 });
    expect(s).toEqual(before);
  });
  it('moves requested card ids out of hands, draw pile, Wild stacks and hidden discards without duplicates', () => {
    const s = fixture();
    const hand = [s.players[0]!.hand[0]!.id, s.players[1]!.hand[1]!.id, s.drawDeck[0]!.id,
      s.players[0]!.discardPile[0]!.card.id, 'wild-industry-1', 'wild-location-2'];
    const edited = applySandboxPatch(s, { type: 'player', playerId: 'p1', hand });
    expect(edited.players[0]!.hand.map(c => c.id)).toEqual(hand);
    expect(inventory(edited)).toEqual(inventory(s));
    expect(edited.wildIndustryDeck).toHaveLength(3);
    expect(edited.players[0]!.discardPile[0]!.isFaceDown).toBe(true);
    expect(edited.players[1]!.hand).toHaveLength(8);
    const rail = applySandboxPatch(edited, { type: 'rail' });
    expect(inventory(rail)).toEqual(inventory(s));
    expect(rail.wildIndustryDeck).toHaveLength(4);
  });
  it('sets links, tiles, flips and merchant beer, and removes pieces without awarding income', () => {
    const s = fixture();
    const placed = applySandboxPatch(s, [
      { type: 'place_link', linkId: 'cannock-farm-north', ownerId: 'p2' },
      { type: 'place_tile', locationId: 'farm-north', slotIndex: 0, ownerId: 'p1', industry: 'brewery', level: 2 },
      { type: 'merchant', merchantId: 'oxford:0', merchantType: 'any', beer: 0 },
    ]);
    expect(placed.boardTiles[0]!.resources).toBe(1);
    const flipped = applySandboxPatch(placed, [
      { type: 'flip_tile', tileId: 'farm-north:0' }, { type: 'merchant', merchantId: 'oxford:0', beer: 1 },
    ]);
    expect(flipped.players[0]!.incomeSpace).toBe(10);
    expect(flipped.boardTiles[0]).toMatchObject({ flipped: true, resources: 0 });
    expect(flipped.merchants.find(m => m.id === 'oxford:0')!.beer).toBe(1);
    const removed = applySandboxPatch(flipped, [
      { type: 'remove_tile', tileId: 'farm-north:0' }, { type: 'remove_link', linkId: 'cannock-farm-north' },
      { type: 'merchant', merchantId: 'oxford:0', merchantType: 'blank' },
    ]);
    expect(removed.boardTiles).toHaveLength(0);
    expect(removed.links).toHaveLength(0);
    expect(removed.merchants.find(m => m.id === 'oxford:0')!.beer).toBe(0);
    expect(s.links).toHaveLength(0);
  });
  it('jumps to Rail with proper cleanup, order, deal and barrels but no speculative scoring', () => {
    const s = fixture();
    tile(s, 'dudley', 0, 'coal', 1);
    tile(s, 'birmingham', 1, 'manufacturer', 2, 'p1', { flipped: true });
    links(s, 'birmingham-dudley');
    s.merchants.forEach(m => { m.beer = 0; });
    const rail = applySandboxPatch(s, { type: 'rail' });
    expect(rail).toMatchObject({ era: 'rail', round: 1, actionsRemaining: 2, links: [], turnOrder: s.turnOrder });
    expect(rail.players.every(p => p.hand.length === 8 && !p.discardPile.length && !p.vp)).toBe(true);
    expect(rail.boardTiles.map(t => t.level)).toEqual([2]);
    expect(rail.merchants.every(m => m.beer === (m.type === 'blank' ? 0 : 1))).toBe(true);
    expect(rail.drawDeck).toHaveLength(24);
  });
  it('rejects invalid edits atomically', () => {
    const s = fixture();
    const original = structuredClone(s);
    const invalid: SandboxPatch[] = [
      { type: 'markets', coal: 15 }, { type: 'markets', iron: -1 }, { type: 'player', playerId: 'p1', incomeSpace: 100 },
      { type: 'place_tile', locationId: 'farm-north', slotIndex: 0, industry: 'iron', level: 2, ownerId: 'p1' },
      { type: 'player', playerId: 'p1', hand: ['wild-industry-1', 'wild-industry-1'] },
      { type: 'merchant', merchantId: 'oxford:0', merchantType: 'blank', beer: 1 },
    ];
    for (const patch of invalid) {
      expect(() => applySandboxPatch(s, [{ type: 'rail' }, patch])).toThrow();
      expect(s).toEqual(original);
    }
  });
});

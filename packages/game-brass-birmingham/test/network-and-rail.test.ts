import { describe, expect, it } from 'vitest';
import {
  LINKS, areConnected, coalSources, connectedMerchants, hasNetwork, isInPlayerNetwork,
  previewAction, scoreLink, shortestLinkDistance, type NetworkAction,
} from '../src/index.js';
import { card, fixture, links, merchant, play, reject, tile } from './helpers.js';

describe('board networks', () => {
  it('distinguishes ownership from connectivity and follows all owners for shortest distance', () => {
    const s = fixture();
    tile(s, 'dudley', 0, 'coal', 1);
    links(s, 'birmingham-dudley', 'birmingham-oxford', 'dudley-kidderminster', 'kidderminster-worcester');
    expect(isInPlayerNetwork(s, 'p1', 'dudley')).toBe(true);
    expect(isInPlayerNetwork(s, 'p1', 'birmingham')).toBe(false);
    expect(isInPlayerNetwork(s, 'p2', 'farm-south')).toBe(true);
    expect(areConnected(s, 'dudley', 'dudley')).toBe(true);
    expect(shortestLinkDistance(s, 'farm-south', 'oxford')).toBe(4);
    expect(shortestLinkDistance(s, 'dudley', 'nottingham')).toBe(Infinity);
    links(s, 'birmingham-worcester');
    expect(shortestLinkDistance(s, 'farm-south', 'oxford')).toBe(3);
    merchant(s, 'oxford', 'cotton');
    merchant(s, 'oxford', 'blank', 1);
    expect(connectedMerchants(s, 'farm-south').map(m => m.id)).toEqual(['oxford:0']);
  });
  it('treats the three endpoints as pairwise one hop, expanding the network and scoring all three', () => {
    const s = fixture();
    tile(s, 'farm-south', 0, 'brewery', 1, 'p1', { flipped: true });
    tile(s, 'worcester', 0, 'cotton', 2, 'p2', { flipped: true });
    tile(s, 'worcester', 1, 'cotton', 2, 'p2');
    tile(s, 'kidderminster', 0, 'coal', 1, 'p2', { flipped: true });
    const next = play(s, { type: 'network', cardId: card(s), linkIds: ['kidderminster-worcester'] });
    for (const id of ['farm-south', 'worcester', 'kidderminster'] as const) expect(isInPlayerNetwork(next, 'p1', id)).toBe(true);
    expect(shortestLinkDistance(next, 'farm-south', 'worcester')).toBe(1);
    expect(shortestLinkDistance(next, 'farm-south', 'kidderminster')).toBe(1);
    expect(scoreLink(next, 'kidderminster-worcester')).toBe(6);
  });
  it('starts anywhere without pieces, then requires adjacency even with no industries', () => {
    const s = fixture();
    expect(hasNetwork(s, 'p1')).toBe(false);
    const next = play(s, { type: 'network', cardId: card(s), linkIds: ['cannock-farm-north'] });
    expect(next.players[0]).toMatchObject({ money: 97, spent: 3 });
    expect(isInPlayerNetwork(next, 'p1', 'farm-north')).toBe(true);
    reject(next, { type: 'network', cardId: card(next), linkIds: ['birmingham-oxford'] }, 'NETWORK');
    reject(next, { type: 'network', cardId: card(next), linkIds: ['cannock-farm-north'] }, 'OCCUPIED_LINK');
    expect(play(next, { type: 'network', cardId: card(next), linkIds: ['cannock-stafford'] }).links).toHaveLength(2);
  });
  it('enforces canal-only and rail-only routes, count, and money', () => {
    const s = fixture();
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['burton-on-trent-walsall'] };
    expect(play(s, a).links).toHaveLength(1);
    reject(s, { ...a, linkIds: ['birmingham-nuneaton'] }, 'LINK_ERA');
    reject(s, { ...a, linkIds: ['cannock-walsall', 'cannock-stafford'] }, 'LINK_COUNT');
    reject(s, { ...a, linkIds: [] }, 'LINK_COUNT');
    s.players[0]!.money = 2;
    reject(s, a, 'FUNDS');
    s.era = 'rail';
    s.players[0]!.money = 17;
    reject(s, a, 'LINK_ERA');
    links(s, 'birmingham-oxford');
    expect(play(s, { ...a, linkIds: ['birmingham-nuneaton'] }).links).toHaveLength(2);
  });
  it('limits the supply to 14 links per player even with 13 and a double rail', () => {
    const s = fixture('rail');
    s.links = LINKS.slice(0, 14).map(l => ({ id: l.id, ownerId: 'p1' }));
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-nuneaton'] };
    reject(s, a, 'LINK_LIMIT');
    s.links.pop();
    reject(s, { ...a, linkIds: ['birmingham-nuneaton', 'coventry-nuneaton'] }, 'LINK_LIMIT');
    expect(play(s, a).links).toHaveLength(14);
  });
});

describe('rail resource timing', () => {
  it('charges £5 plus coal after the link connects to the market', () => {
    const s = fixture('rail');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-oxford'] };
    expect(coalSources(s, 'birmingham')).toEqual([]);
    const next = play(s, a);
    expect(next.players[0]).toMatchObject({ money: 94, spent: 6 });
    expect(next.coalMarket).toBe(12);
    reject(s, { ...a, beerSources: ['oxford:0'] }, 'SOURCE_COUNT');
    reject(s, { ...a, linkIds: ['birmingham-walsall'] }, 'NO_SOURCE');
  });
  it('measures coal from both ends of a new link and gives neither end priority', () => {
    const s = fixture('rail');
    const x = tile(s, 'dudley', 0, 'coal', 2, 'p2');
    const y = tile(s, 'kidderminster', 0, 'coal', 2, 'p2');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['dudley-kidderminster'] };
    reject(s, a, 'CHOOSE_SOURCE');
    expect(previewAction(s, 'p1', a)?.resourceChoices[0]!.sources).toEqual([x, y]);
    expect(play(s, { ...a, coalSources: [y] }).boardTiles[1]!.resources).toBe(2);
  });
  it('will not use coal reached only by the second link for the first rail', () => {
    const s = fixture('rail');
    tile(s, 'farm-north', 0, 'brewery', 2, 'p2');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-walsall', 'birmingham-oxford'] };
    reject(s, a, 'NO_SOURCE');
    const own = tile(s, 'stafford', 0, 'brewery', 2);
    s.links.push({ id: 'birmingham-dudley', ownerId: 'p1' });
    reject(s, a, 'NO_SOURCE');
    const next = play(s, { ...a, linkIds: ['birmingham-oxford', 'birmingham-walsall'], beerSources: [own] });
    expect(next.players[0]).toMatchObject({ money: 82, spent: 18 });
    expect(next.coalMarket).toBe(11);
    expect(next.boardTiles[1]!.resources).toBe(1);
  });
  it('expands for the second link and can consume the newly connected opponent beer', () => {
    const s = fixture('rail');
    tile(s, 'birmingham', 0, 'cotton', 2);
    tile(s, 'dudley', 0, 'coal', 2, 'p2', { resources: 2 });
    tile(s, 'walsall', 1, 'brewery', 2, 'p2', { resources: 1 });
    links(s, 'birmingham-dudley');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-tamworth', 'tamworth-walsall'] };
    const next = play(s, a);
    expect(next.players[0]).toMatchObject({ money: 85, spent: 15 });
    expect(next.boardTiles.map(t => t.flipped)).toEqual([false, true, true]);
    expect(next.players[1]!.incomeSpace).toBe(22);
    reject(s, { ...a, linkIds: ['tamworth-walsall', 'birmingham-tamworth'] }, 'NETWORK');
    reject(s, { ...a, linkIds: ['birmingham-tamworth', 'birmingham-tamworth'] }, 'OCCUPIED_LINK');
  });
  it('refuses opponent beer connected only to the first of two disconnected branches', () => {
    const s = fixture('rail');
    tile(s, 'birmingham', 0, 'cotton', 2);
    tile(s, 'coalbrookdale', 1, 'iron', 2);
    tile(s, 'walsall', 1, 'brewery', 2, 'p2');
    links(s, 'birmingham-walsall');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-oxford', 'coalbrookdale-shrewsbury'] };
    reject(s, a, 'NO_SOURCE');
    expect(play(s, { ...a, linkIds: ['coalbrookdale-shrewsbury', 'birmingham-oxford'] }).boardTiles[2]!.resources).toBe(1);
  });
  it('rejects merchant beer for rail, including an explicit choice when another brewery is available', () => {
    const s = fixture('rail');
    const id = merchant(s, 'oxford');
    const a: NetworkAction = { type: 'network', cardId: card(s), linkIds: ['birmingham-oxford', 'birmingham-walsall'], beerSources: [id] };
    reject(s, a, 'NO_SOURCE');
    tile(s, 'walsall', 1, 'brewery', 2, 'p2');
    reject(s, a, 'INVALID_SOURCE');
    s.players[0]!.money = 17;
    reject(s, { ...a, beerSources: undefined }, 'FUNDS');
  });
  it('does not commit the first link or flip when the second has no coal', () => {
    const s = fixture('rail');
    tile(s, 'dudley', 0, 'coal', 2, 'p2', { resources: 1 });
    tile(s, 'walsall', 1, 'brewery', 2, 'p2');
    reject(s, { type: 'network', cardId: card(s), linkIds: ['birmingham-dudley', 'birmingham-walsall'] }, 'NO_SOURCE');
  });
});

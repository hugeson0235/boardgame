import { describe, expect, it } from 'vitest';
import { coalSources, previewAction, type BuildAction } from '../src/index.js';
import { fixture, give, links, play, reject, tile } from './helpers.js';

describe('card, location and mat restrictions', () => {
  it('allows a matching location or Wild Location outside the network but rejects the wrong city', () => {
    const s = fixture();
    tile(s, 'cannock', 1, 'coal', 1);
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'location-worcester-1'), locationId: 'worcester', slotIndex: 0, industry: 'cotton',
    };
    expect(play(s, build).players[0]!.money).toBe(88);
    reject(s, { ...build, cardId: give(s, 'location-birmingham-1') }, 'LOCATION_CARD');
    expect(play(s, { ...build, cardId: give(s, 'wild-location-1') }).boardTiles).toHaveLength(2);
  });

  it('restricts industry and Wild Industry cards to the network once any link or tile is owned', () => {
    const s = fixture();
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'industry-cotton-manufacturer-1'),
      locationId: 'worcester', slotIndex: 0, industry: 'cotton',
    };
    expect(play(s, build).boardTiles).toHaveLength(1);
    reject(s, { ...build, cardId: give(s, 'industry-coal-1') }, 'INDUSTRY_CARD');
    s.links.push({ id: 'derby-nottingham', ownerId: 'p1' });
    reject(s, build, 'NETWORK');
    const wild = give(s, 'wild-industry-1');
    reject(s, { ...build, cardId: wild }, 'NETWORK');
    s.links.push({ id: 'gloucester-worcester', ownerId: 'p1' });
    expect(play(s, { ...build, cardId: wild }).boardTiles[0]?.level).toBe(1);
  });

  it.each(['farm-north', 'farm-south'] as const)('forbids Location wilds on %s and allows both types of industry card', locationId => {
    const s = fixture();
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'wild-location-1'), industry: 'brewery', locationId, slotIndex: 0,
    };
    reject(s, build, 'LOCATION_CARD');
    for (const id of ['industry-brewery-1', 'wild-industry-1']) {
      const next = play(s, { ...build, cardId: give(s, id) });
      expect(next.boardTiles[0]).toMatchObject({ resources: 1, locationId });
      expect(next.ironMarket).toBe(7);
      expect(next.players[0]!.money).toBe(93);
    }
  });

  it('requires a free single-icon space before a dual slot, including when one single is occupied', () => {
    const s = fixture();
    tile(s, 'birmingham', 1, 'manufacturer', 1, 'p2');
    s.players[0]!.mat.manufacturer = [2];
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'location-birmingham-1'), industry: 'manufacturer', locationId: 'birmingham', slotIndex: 0,
    };
    reject(s, build, 'SINGLE_SLOT');
    expect(play(s, { ...build, slotIndex: 3 }).boardTiles[1]?.slotIndex).toBe(3);
    tile(s, 'birmingham', 3, 'manufacturer', 2, 'p2');
    expect(play(s, build).boardTiles[2]?.slotIndex).toBe(0);
    reject(s, { ...build, slotIndex: 2 }, 'SLOT');
    reject(s, { ...build, slotIndex: -1 }, 'SLOT');
  });

  it('enforces a single Canal tile per city and permits multiple in Rail', () => {
    const s = fixture();
    tile(s, 'birmingham', 0, 'cotton', 1);
    s.players[0]!.mat.manufacturer = [2, 2];
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'location-birmingham-1'), industry: 'manufacturer', locationId: 'birmingham', slotIndex: 1,
    };
    reject(s, build, 'CANAL_LIMIT');
    s.era = 'rail';
    expect(play(s, build).boardTiles).toHaveLength(2);
  });

  it.each([
    ['brewery', 'farm-south', 0], ['cotton', 'worcester', 0], ['manufacturer', 'walsall', 0],
    ['iron', 'dudley', 1], ['coal', 'cannock', 1],
  ] as const)('blocks exposed level I %s in Rail without skipping to level II', (industry, locationId, slotIndex) => {
    const s = fixture('rail');
    reject(s, { type: 'build', cardId: give(s, 'wild-industry-1'), industry, locationId, slotIndex }, 'ERA');
  });

  it('permits Pottery I in Rail and refuses a build after the mat empties', () => {
    const s = fixture('rail');
    const a: BuildAction = { type: 'build', cardId: give(s, 'location-stafford-1'), industry: 'pottery', locationId: 'stafford', slotIndex: 1 };
    const next = play(s, a);
    expect(next.boardTiles[0]).toMatchObject({ industry: 'pottery', level: 1 });
    expect(next.players[0]!.mat.pottery).toEqual([2, 3, 4, 5]);
    s.players[0]!.mat.pottery = [];
    reject(s, a, 'EMPTY_STACK');
  });
  it.each([['pottery', 5, 'stafford', 1], ['brewery', 4, 'farm-north', 0]] as const)(
    'keeps %s level %i Rail-only', (industry, level, locationId, slotIndex) => {
      const s = fixture();
      s.players[0]!.mat[industry] = [level];
      reject(s, { type: 'build', industry, locationId, slotIndex, cardId: give(s, 'wild-industry-1') }, 'ERA');
    });
  it('places two barrels on a new Rail brewery', () => {
    const s = fixture('rail');
    s.players[0]!.mat.brewery = [2, 2];
    const next = play(s, { type: 'build', industry: 'brewery', locationId: 'farm-north', slotIndex: 0, cardId: give(s, 'industry-brewery-1') });
    expect(next.boardTiles[0]?.resources).toBe(2);
  });
});

describe('overbuilding', () => {
  it('replaces an own tile with a higher level of its industry, discarding leftover resources without a flip', () => {
    const s = fixture();
    tile(s, 'cannock', 1, 'coal', 1);
    const build: BuildAction = {
      type: 'build', cardId: give(s, 'location-cannock-1'), locationId: 'cannock', industry: 'coal', slotIndex: 1,
    };
    reject(s, build, 'OVERBUILD_LEVEL');
    s.players[0]!.mat.coal.shift();
    const next = play(s, build);
    expect(next.boardTiles).toHaveLength(1);
    expect(next.boardTiles[0]).toMatchObject({ level: 2, resources: 3 });
    expect(next.players[0]!.incomeSpace).toBe(10);
    expect(next.coalMarket).toBe(13);
  });
  it('cannot change industry on a dual slot or replace an opponent goods tile', () => {
    const s = fixture();
    tile(s, 'stafford', 0, 'manufacturer', 1);
    s.players[0]!.mat.brewery = [2];
    const a: BuildAction = { type: 'build', cardId: give(s, 'location-stafford-1'), locationId: 'stafford', industry: 'brewery', slotIndex: 0 };
    reject(s, a, 'OVERBUILD_LEVEL');
    s.boardTiles[0]!.ownerId = 'p2';
    s.players[0]!.mat.manufacturer = [2];
    reject(s, { ...a, industry: 'manufacturer' }, 'OVERBUILD_OWNER');
  });
  it.each(['coal', 'iron'] as const)('requires zero %s anywhere on the board and in its market to replace an opponent', industry => {
    const s = fixture();
    const slotIndex = industry === 'coal' ? 0 : 1;
    tile(s, 'dudley', slotIndex, industry, 1, 'p2', { flipped: true });
    links(s, 'birmingham-dudley', 'birmingham-oxford');
    s.players[0]!.mat[industry].shift();
    const a: BuildAction = { type: 'build', cardId: give(s, 'location-dudley-1'), locationId: 'dudley', industry, slotIndex };
    reject(s, a, 'OVERBUILD_OWNER');
    s[industry === 'coal' ? 'coalMarket' : 'ironMarket'] = 0;
    tile(s, 'coalbrookdale', industry === 'coal' ? 2 : 1, industry, 1, 'p1', { resources: 1 });
    reject(s, a, 'OVERBUILD_OWNER');
    s.boardTiles.pop();
    expect(play(s, a).boardTiles[0]).toMatchObject({ ownerId: 'p1', level: 2, flipped: true });
  });
});

describe('mineral consumption and auto-sales', () => {
  function twoCoal() {
    const s = fixture();
    s.players[0]!.mat.manufacturer = [3];
    const action: BuildAction = {
      type: 'build', cardId: give(s, 'location-birmingham-1'), industry: 'manufacturer', locationId: 'birmingham', slotIndex: 1,
    };
    return { s, action };
  }
  it('resolves a tie by explicit source, then recomputes the closest mine after depletion', () => {
    const { s, action } = twoCoal();
    links(s, 'birmingham-dudley', 'birmingham-coventry', 'dudley-kidderminster', 'birmingham-oxford');
    const a = tile(s, 'dudley', 0, 'coal', 1, 'p2', { resources: 1 });
    const b = tile(s, 'coventry', 1, 'coal', 2, 'p2');
    const c = tile(s, 'kidderminster', 0, 'coal', 1, 'p2');
    expect(coalSources(s, 'birmingham')).toEqual([a, b]);
    reject(s, action, 'CHOOSE_SOURCE');
    for (const source of [c, 'market']) reject(s, { ...action, coalSources: [source] }, 'INVALID_SOURCE');
    const next = play(s, { ...action, coalSources: [a] });
    expect(next.boardTiles.map(t => t.resources)).toEqual([0, 2, 2, 0]);
    expect(next.boardTiles[0]!.flipped).toBe(true);
    expect(next.players[1]!.incomeSpace).toBe(14);
    expect(next.coalMarket).toBe(13);
    expect(play(s, { ...action, coalSources: [b, b] }).boardTiles[1]!.resources).toBe(1);
  });
  it('spills to a more distant mine and then from that mine to market', () => {
    const { s, action } = twoCoal();
    links(s, 'birmingham-dudley', 'dudley-kidderminster', 'birmingham-oxford');
    tile(s, 'dudley', 0, 'coal', 1, 'p2', { resources: 1 });
    tile(s, 'kidderminster', 0, 'coal', 2, 'p2', { resources: 1 });
    const next = play(s, action);
    expect(next.players[1]!.incomeSpace).toBe(21);
    expect(next.coalMarket).toBe(13);
    s.boardTiles.shift();
    expect(play(s, action)).toMatchObject({ coalMarket: 12 });
    expect(previewAction(s, 'p1', action)).toMatchObject({ cost: 13, moneyDelta: -13 });
  });
  it('requires coal access even for fallback, paying the last £7 and then £8 without a negative market', () => {
    const { s, action } = twoCoal();
    s.coalMarket = 1;
    tile(s, 'dudley', 0, 'coal', 1, 'p2');
    reject(s, action, 'NO_SOURCE');
    links(s, 'birmingham-oxford');
    expect(play(s, action).players[0]!.money).toBe(73);
    expect(play(s, action).coalMarket).toBe(0);
    s.coalMarket = 0;
    expect(play(s, action).players[0]!.money).toBe(72);
    s.links = [];
    reject(s, action, 'NO_SOURCE');
  });
  it('rolls back payment and an opponent flip if a second coal cube is unaffordable', () => {
    const { s, action } = twoCoal();
    links(s, 'birmingham-dudley', 'birmingham-oxford');
    tile(s, 'dudley', 0, 'coal', 1, 'p2', { resources: 1 });
    s.players[0]!.money = 12;
    reject(s, action, 'FUNDS');
  });
  it('sells connected coal to the highest vacant prices and caps the resulting income', () => {
    const s = fixture();
    s.coalMarket = 11;
    s.players[0]!.incomeSpace = 98;
    const a: BuildAction = { type: 'build', industry: 'coal', locationId: 'belper', slotIndex: 1, cardId: give(s, 'industry-coal-1') };
    expect(play(s, a).boardTiles[0]!.resources).toBe(2);
    links(s, 'belper-derby', 'derby-nottingham');
    const next = play(s, a);
    expect(next.players[0]).toMatchObject({ money: 98, incomeSpace: 99, spent: 5 });
    expect(next.coalMarket).toBe(13);
    expect(next.boardTiles[0]).toMatchObject({ resources: 0, flipped: true });
    s.coalMarket = 13;
    expect(play(s, a).boardTiles[0]).toMatchObject({ resources: 1, flipped: false });
  });
  it('sells iron without a trade connection only after full payment', () => {
    const s = fixture();
    tile(s, 'dudley', 0, 'coal', 1, 'p2');
    s.ironMarket = 6;
    const a: BuildAction = { type: 'build', industry: 'iron', locationId: 'dudley', slotIndex: 1, cardId: give(s, 'industry-iron-1') };
    s.players[0]!.money = 4;
    reject(s, a, 'FUNDS');
    s.players[0]!.money = 5;
    const next = play(s, a);
    expect(next.ironMarket).toBe(10);
    expect(next.players[0]).toMatchObject({ money: 6, spent: 5, incomeSpace: 13 });
    expect(next.boardTiles[1]).toMatchObject({ resources: 0, flipped: true });
    s.ironMarket = 10;
    expect(play(s, a).boardTiles[1]).toMatchObject({ resources: 4, flipped: false });
  });
});

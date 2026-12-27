import { describe, expect, it } from 'vitest';
import {
  ALL_CARDS, BREWERY_BARRELS, BUILD_LOCATIONS, CHARACTERS, CITIES, COAL_MARKET, FARMS, INCOME_TRACK,
  INDUSTRIES, IRON_MARKET, LINKS, LINK_BY_ID, LINK_LIMIT, MAIN_DECK, MERCHANT_LOCATIONS, MERCHANT_TILES,
  PLAYER_COLORS, TILE_DEFINITIONS, WILD_INDUSTRY_CARDS, WILD_LOCATION_CARDS, advanceIncomeSpace,
  buyPrice, cardName, createPlayerMat, incomeLevel, loanBacktrack, resourcesPlaced, sellPrice, tileDefinition,
} from '../src/index.js';

describe('section 3 topology and names', () => {
  it('preserves the 20 named cities, banner filters and slot order', () => {
    expect(CITIES).toHaveLength(20);
    expect(CITIES.map(c => c.slots.map(slot => slot.join('+')).join(' '))).toEqual([
      'cotton+manufacturer coal pottery', 'cotton+brewery cotton+manufacturer iron',
      'cotton+manufacturer cotton+coal', 'cotton+manufacturer pottery+iron manufacturer',
      'cotton+brewery manufacturer+coal', 'manufacturer+brewery cotton+brewery',
      'manufacturer+brewery pottery', 'manufacturer+coal brewery', 'manufacturer+coal coal',
      'cotton+coal cotton+coal', 'iron+manufacturer manufacturer+brewery', 'manufacturer manufacturer+coal',
      'iron+brewery iron coal', 'coal iron', 'cotton+coal cotton', 'cotton cotton',
      'cotton+manufacturer manufacturer iron manufacturer', 'pottery manufacturer+coal iron+manufacturer',
      'manufacturer+brewery cotton+coal', 'manufacturer+coal iron',
    ]);
    expect(['teal', 'blue', 'red', 'brown', 'purple'].map(r => CITIES.filter(c => c.region === r).length))
      .toEqual([2, 4, 5, 5, 4]);
    expect(FARMS.map(f => [f.id, f.slots])).toEqual([['farm-north', [['brewery']]], ['farm-south', [['brewery']]]]);
    expect(MERCHANT_LOCATIONS.map(m => [m.id, m.slotCount, m.linkIcons])).toEqual([
      ['shrewsbury', 1, 2], ['gloucester', 2, 2], ['oxford', 2, 2], ['warrington', 2, 2], ['nottingham', 2, 2],
    ]);
  });

  it('has exactly 39 undirected links with one hyperedge and no hidden farm link', () => {
    expect(new Set(LINKS.map(l => l.id)).size).toBe(39);
    expect(LINKS).toHaveLength(39);
    expect(['both', 'canal', 'rail'].map(e => LINKS.filter(l => e === l.era).length)).toEqual([30, 1, 8]);
    expect(LINK_BY_ID['burton-on-trent-walsall'].era).toBe('canal');
    expect(LINKS.filter(l => l.era === 'rail').map(l => l.id)).toEqual([
      'belper-leek', 'birmingham-nuneaton', 'birmingham-redditch', 'burton-on-trent-cannock',
      'coventry-nuneaton', 'derby-uttoxeter', 'stone-uttoxeter', 'tamworth-walsall',
    ]);
    expect(LINKS.filter(l => l.endpoints.length !== 2).map(l => l.endpoints))
      .toEqual([['kidderminster', 'worcester', 'farm-south']]);
    expect(LINKS.filter(l => l.endpoints.includes('farm-north')).map(l => l.id)).toEqual(['cannock-farm-north']);
    expect(LINKS.filter(l => l.endpoints.includes('farm-south'))).toHaveLength(1);
    for (const m of MERCHANT_LOCATIONS) {
      expect(LINKS.filter(l => l.endpoints.includes(m.id)).flatMap(l => l.endpoints.filter(e => e !== m.id)).sort())
        .toEqual([...m.connectedCities].sort());
    }
    expect(LINK_LIMIT).toBe(14);
  });

  it('exposes bilingual names for every board space, card and character and two figures per color', () => {
    expect(CHARACTERS).toHaveLength(8);
    for (const { name } of [...BUILD_LOCATIONS, ...MERCHANT_LOCATIONS, ...CHARACTERS]) {
      expect(name.ko).toMatch(/[가-힣]/);
      expect(name.en).toMatch(/[A-Za-z]/);
    }
    for (const c of ALL_CARDS) expect(cardName(c).ko).toMatch(/[가-힣]/);
    expect(Object.values(PLAYER_COLORS)).toEqual(['#c0392b', '#d49b24', '#7b4298', '#dcd4c2']);
    for (const color of Object.keys(PLAYER_COLORS)) expect(CHARACTERS.filter(c => c.color === color)).toHaveLength(2);
  });
});

describe('component counts and values', () => {
  it('accounts for each city card and the mixed Uttoxeter threshold', () => {
    const counts = CITIES.map(c => MAIN_DECK.filter(x => x.type === 'location' && x.locationId === c.id).length);
    expect(counts).toEqual([2, 3, 2, 3, 2, 2, 2, 2, 2, 1, 1, 2, 3, 2, 2, 2, 3, 3, 1, 1]);
    expect(MAIN_DECK.filter(c => c.type === 'location' && c.locationId === 'uttoxeter').map(c => c.minPlayers))
      .toEqual([3, 4]);
    expect(MAIN_DECK).toHaveLength(64);
    expect(WILD_INDUSTRY_CARDS).toHaveLength(4);
    expect(WILD_LOCATION_CARDS).toHaveLength(4);
    expect(new Set(ALL_CARDS.map(c => c.id)).size).toBe(72);
  });
  it.each([
    [2, 40, 27, 2, 0, 'any blank blank cotton manufacturer'],
    [3, 54, 35, 2, 6, 'any blank blank blank cotton manufacturer pottery'],
    [4, 64, 41, 3, 8, 'any blank blank blank cotton cotton manufacturer manufacturer pottery'],
  ] as const)('scales deck and merchant pools for %i players', (n, size, locations, singles, dual, types) => {
    const deck = MAIN_DECK.filter(c => c.minPlayers <= n);
    expect(deck).toHaveLength(size);
    expect(deck.filter(c => c.type === 'location')).toHaveLength(locations);
    for (const [name, num] of Object.entries({ iron: 4, brewery: 5, coal: singles, pottery: singles, 'cotton manufacturer': dual })) {
      expect(deck.filter(c => c.type === 'industry' && c.industries.join(' ') === name)).toHaveLength(num);
    }
    expect(MERCHANT_TILES.filter(m => m.minPlayers <= n).map(m => m.type).sort().join(' ')).toBe(types);
  });

  it('has all 29 definitions and 45 tiles on each independent mat', () => {
    const mat = createPlayerMat();
    expect(TILE_DEFINITIONS).toHaveLength(29);
    expect(INDUSTRIES.map(i => mat[i].length)).toEqual([11, 11, 5, 7, 4, 7]);
    expect(Object.values(mat).flat()).toHaveLength(45);
    expect(mat.manufacturer).toEqual([1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8]);
    mat.cotton.pop();
    expect(createPlayerMat().cotton).toHaveLength(11);
    const names = (defs: typeof TILE_DEFINITIONS) => defs.map(t => t.industry + t.level);
    expect(names(TILE_DEFINITIONS.filter(t => !t.developable))).toEqual(['pottery1', 'pottery3']);
    expect(names(TILE_DEFINITIONS.filter(t => !t.canalEraBuildable))).toEqual(['pottery5', 'brewery4']);
    expect(names(TILE_DEFINITIONS.filter(t => !t.railEraBuildable))).toEqual(['cotton1', 'manufacturer1', 'coal1', 'iron1', 'brewery1']);
    expect(tileDefinition('manufacturer', 3)).toMatchObject({ coal: 2, beerToFlip: 0, linkIcons: 0, incomeAdvance: 4 });
    expect(tileDefinition('manufacturer', 7)).toMatchObject({ beerToFlip: 0, linkIcons: 0 });
    expect(tileDefinition('pottery', 2).cost + tileDefinition('pottery', 4).cost).toBe(0);
    expect(tileDefinition('pottery', 5)).toMatchObject({ cost: 24, vp: 20, beerToFlip: 2, coal: 2 });
    expect(BREWERY_BARRELS).toEqual({ canal: 1, rail: 2 });
    expect(resourcesPlaced(tileDefinition('brewery', 2), 'rail')).toBe(2);
  });

  it('keeps the occupied suffix of each market separate from the unlimited fallback', () => {
    expect(COAL_MARKET).toEqual({ prices: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7], initial: 13, fallback: 8 });
    expect(IRON_MARKET).toEqual({ prices: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], initial: 8, fallback: 6 });
    for (const m of [COAL_MARKET, IRON_MARKET]) {
      expect(buyPrice(m, 0)).toBe(m.fallback);
      expect(sellPrice(m, m.prices.length)).toBe(0);
      for (let i = 0; i < m.prices.length; i++) expect(sellPrice(m, i)).toBe(buyPrice(m, i + 1));
    }
  });
  it('maps all 100 spaces, caps advances, and sends every legal loan to the top of its target level', () => {
    const track = Array.from({ length: 41 }, (_, i) => i - 10)
      .flatMap(level => Array<number>(level <= 0 ? 1 : level <= 10 ? 2 : level <= 20 || level === 30 ? 3 : 4).fill(level));
    expect(INCOME_TRACK).toEqual(track);
    expect(track).toHaveLength(100);
    for (const [i, level] of track.entries()) {
      expect(incomeLevel(i)).toBe(level);
      expect(loanBacktrack(i)).toBe(i < 3 ? null : track.lastIndexOf(level - 3));
    }
    expect(advanceIncomeSpace(95, 7)).toBe(99);
  });
});

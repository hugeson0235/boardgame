import { describe, expect, it } from 'vitest';
import {
  brassBirminghamGame as game, COAL_MARKET, IRON_MARKET, projectState,
  type BrassAction, type BrassState,
} from '@boardgame/game-brass-birmingham';
import { BOXES, clearanceOf, LINK_SHAPES, SLOT } from '../components/board/geometry';
import { boardMatrix, boardPoint, marketCenter, projectPoint, slotCenter } from './fxTypes';
import { diffStateToFx, isForwardStep } from './stateDiffFx';
import { hydrateView } from './view';

const initial = () => game.createInitialState({
  variant: 'standard',
  players: [
    { id: 'p1', displayName: 'Ada', color: 'red' },
    { id: 'p2', displayName: 'Henry', color: 'purple' },
  ],
}, 'fx');

function move(state: BrassState, action?: BrassAction) {
  const playerId = game.getCurrentPlayerIds(state)[0]!;
  const player = state.players.find((p) => p.id === playerId)!;
  return game.applyAction(state, playerId, action ?? { type: 'pass', cardId: player.hand[0]!.id }).state;
}

const player = { kind: 'anchor', name: 'player-p1' };
const oxford = { id: 'birmingham-oxford', ownerId: 'p1' } as const;
const works = { kind: 'slot', locationId: 'birmingham', slotIndex: 2 };
const ironBuild = {
  type: 'build', industry: 'iron', locationId: 'birmingham', slotIndex: 2, cardId: 'location-birmingham-2',
} as const;

describe('state changes', () => {
  it('is silent on unchanged positions and deterministic without mutating either snapshot', () => {
    const before = initial();
    const after = move(before);
    const originals = structuredClone([before, after]);
    expect(diffStateToFx(before, structuredClone(before), 'ko')).toEqual([]);
    const events = diffStateToFx(before, after, 'ko');
    expect(diffStateToFx(before, after, 'ko')).toEqual(events);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    expect([before, after]).toEqual(originals);
  });

  it('shows a loan, its income penalty, the discard, the refill and the next turn', () => {
    const before = initial();
    const after = move(before, { type: 'loan', cardId: before.players[0]!.hand[0]!.id });
    const events = diffStateToFx(before, after, 'ko');
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'coin-fly', to: player, amount: 30 }),
      expect.objectContaining({ at: player, text: '+£30', tone: 'money-gain' }),
      expect.objectContaining({ at: player, text: '-3 수입', tone: 'income' }),
      expect.objectContaining({ kind: 'card-fly', playerId: 'p1', from: 'hand', to: 'discard', count: 1 }),
      expect.objectContaining({ kind: 'card-fly', playerId: 'p1', from: 'deck', to: 'hand', count: 1 }),
      expect.objectContaining({ variant: 'turn', title: 'Henry의 차례' }),
    ]));
    const spectator = (state: BrassState) => hydrateView(projectState(state, { kind: 'spectator' }));
    expect(diffStateToFx(spectator(before), spectator(after), 'ko')).toEqual(events);
    expect(diffStateToFx(before, after, 'en').at(-1)).toMatchObject({ title: "Henry's Turn" });
  });

  it('uses discard count for a three-card scout and hand count for a wild', () => {
    const before = initial();
    before.actionsRemaining = 2;
    const after = move(before, { type: 'scout', cardIds: before.players[0]!.hand.slice(0, 3).map((c) => c.id) });
    expect(diffStateToFx(before, after, 'ko')).toEqual([expect.objectContaining({ from: 'hand', count: 3 })]);
    after.actionsRemaining = 2;
    const wild = after.players[0]!.hand.at(-1)!;
    expect(diffStateToFx(after, move(after, { type: 'pass', cardId: wild.id }), 'ko'))
      .toEqual([expect.objectContaining({ from: 'hand', count: 1 })]);
  });

  it('moves coal from its exact market socket, pays for construction and sells iron back', () => {
    const before = initial();
    before.links.push(oxford);
    const events = diffStateToFx(before, move(before, ironBuild), 'en');
    expect(events).toContainEqual(expect.objectContaining({
      kind: 'tile-impact', slotId: 'birmingham:2', color: 'red', industry: 'iron',
    }));
    expect(events.filter((e) => e.kind === 'resource-fly')).toMatchObject([
      { resource: 'iron', from: works, to: { kind: 'market', resource: 'iron', index: 1 } },
      { resource: 'iron', from: works, to: { kind: 'market', resource: 'iron', index: 0 } },
      { resource: 'coal', from: { kind: 'market', resource: 'coal', index: 1 }, to: works },
    ]);
    expect(events.filter((e) => e.kind === 'coin-fly')).toMatchObject([
      { from: player, to: works, amount: 6 }, { to: player, amount: 2 },
    ]);
    expect(events).toContainEqual(expect.objectContaining({ text: '-£6', tone: 'money-loss' }));
  });

  it('handles empty-market fallback and a newly built works that immediately flips', () => {
    const before = initial();
    before.links.push(oxford);
    before.coalMarket = 0;
    before.ironMarket = 6;
    const events = diffStateToFx(before, move(before, ironBuild), 'en');
    expect(events).toContainEqual(expect.objectContaining({
      kind: 'resource-fly', from: { kind: 'market', resource: 'coal', index: COAL_MARKET.prices.length }, to: works,
    }));
    expect(events).toContainEqual(expect.objectContaining({ kind: 'tile-flip-burst', vp: 3, incomeAdvance: 3 }));
  });

  it('highlights an overbuild with the same slot ID without spending the removed cubes', () => {
    const before = initial();
    before.boardTiles.push({
      id: 'dudley:0', locationId: 'dudley', slotIndex: 0, industry: 'coal', ownerId: 'p1',
      level: 1, resources: 2, flipped: false,
    });
    before.players[0]!.mat.coal.shift();
    const after = move(before, {
      type: 'build', locationId: 'dudley', slotIndex: 0, industry: 'coal', cardId: 'location-dudley-2',
    });
    const events = diffStateToFx(before, after, 'ko');
    expect(events).toContainEqual(expect.objectContaining({ kind: 'tile-impact', slotId: 'dudley:0' }));
    expect(events.some((e) => e.kind === 'resource-fly')).toBe(false);
  });

  it('uses iron from another player, flipping their tile and awarding them income', () => {
    const before = initial();
    before.boardTiles.push({
      id: 'dudley:1', locationId: 'dudley', slotIndex: 1, industry: 'iron', ownerId: 'p2',
      level: 2, resources: 1, flipped: false,
    });
    const after = move(before, { type: 'develop', industries: ['cotton'], cardId: 'location-worcester-2' });
    const events = diffStateToFx(before, after, 'ko');
    const source = { kind: 'slot', locationId: 'dudley', slotIndex: 1 };
    expect(events).toContainEqual(expect.objectContaining({ kind: 'resource-fly', from: source, to: player, resource: 'iron' }));
    expect(events).toContainEqual(expect.objectContaining({ at: source, text: '+5 승점', tone: 'vp' }));
    expect(events).toContainEqual(expect.objectContaining({ at: source, text: '+3↑' }));
    expect(events).toContainEqual(expect.objectContaining({ at: { kind: 'anchor', name: 'player-p2' }, text: '+3 수입' }));
    expect(diffStateToFx(before, after, 'en')).toContainEqual(expect.objectContaining({ text: '+5 VP' }));
  });

  it('takes beer from the merchant to the industry being sold', () => {
    const before = initial();
    before.links.push(oxford);
    before.boardTiles.push({
      id: 'birmingham:0', locationId: 'birmingham', slotIndex: 0, industry: 'cotton', ownerId: 'p1',
      level: 1, resources: 0, flipped: false,
    });
    const after = move(before, {
      type: 'sell', cardId: 'location-worcester-2', sales: [{ tileId: 'birmingham:0', merchantId: 'oxford:0' }],
    });
    const events = diffStateToFx(before, after, 'ko');
    expect(events.find((e) => e.kind === 'resource-fly')).toMatchObject({
      resource: 'beer', from: { kind: 'merchant', locationId: 'oxford', slotIndex: 0 },
      to: { kind: 'slot', locationId: 'birmingham', slotIndex: 0 },
    });
    expect(events).toContainEqual(expect.objectContaining({ at: player, text: '+7 수입' }));
  });

  it('highlights a canal even when it consumes no resources', () => {
    const before = initial();
    const after = move(before, { type: 'network', linkIds: [oxford.id], cardId: 'location-worcester-2' });
    const events = diffStateToFx(before, after, 'ko');
    const at = { kind: 'link', linkId: oxford.id };
    expect(events).toContainEqual(expect.objectContaining({ kind: 'float-text', at, tone: 'info' }));
    expect(events).toContainEqual(expect.objectContaining({ kind: 'coin-fly', to: at, amount: 3 }));
  });

  it('routes one coal to each rail and the brewery barrel to the second', () => {
    const before = initial();
    before.era = 'rail';
    before.players[0]!.money = 30;
    before.boardTiles.push({
      id: 'nuneaton:0', locationId: 'nuneaton', slotIndex: 0, industry: 'brewery', ownerId: 'p2',
      level: 2, resources: 1, flipped: false,
    });
    const after = move(before, { type: 'network', linkIds: [oxford.id, 'birmingham-nuneaton'], cardId: 'location-worcester-2' });
    expect(diffStateToFx(before, after, 'en').filter((e) => e.kind === 'resource-fly')).toMatchObject([
      { resource: 'coal', to: { kind: 'link', linkId: oxford.id } },
      { resource: 'coal', to: { kind: 'link', linkId: 'birmingham-nuneaton' } },
      { resource: 'beer', from: { kind: 'slot', locationId: 'nuneaton' }, to: { linkId: 'birmingham-nuneaton' } },
    ]);
  });

  it('buys for the first rail before the second reaches a mine', () => {
    const before = initial();
    before.era = 'rail';
    before.boardTiles.push(
      { id: 'dudley:0', locationId: 'dudley', slotIndex: 0, industry: 'coal', ownerId: 'p2',
        level: 2, resources: 1, flipped: false },
      { id: 'farm-north:0', locationId: 'farm-north', slotIndex: 0, industry: 'brewery', ownerId: 'p1',
        level: 2, resources: 2, flipped: false },
    );
    before.links.push({ id: 'birmingham-walsall', ownerId: 'p1' });
    const after = move(before, { type: 'network', linkIds: [oxford.id, 'birmingham-dudley'], cardId: 'location-worcester-2' });
    const coal = diffStateToFx(before, after, 'en').filter((e) => e.kind === 'resource-fly' && e.resource === 'coal');
    expect(coal).toMatchObject([
      { from: { kind: 'market' }, to: { linkId: oxford.id } },
      { from: { kind: 'slot', locationId: 'dudley' }, to: { linkId: 'birmingham-dudley' } },
    ]);
  });

  it('keeps the loan and the round-end debit distinct when spent resets', () => {
    const before = move(initial());
    const after = move(before, { type: 'loan', cardId: before.players[1]!.hand[0]!.id });
    expect(after.players[1]!.money - before.players[1]!.money).toBe(27);
    const events = diffStateToFx(before, after, 'ko');
    expect(events).toContainEqual(expect.objectContaining({ text: '+£30', tone: 'money-gain' }));
    expect(events).toContainEqual(expect.objectContaining({ text: '-£3', tone: 'money-loss' }));
  });

  it('shows VP and spending at the player even when only the spent counter changed', () => {
    const before = initial();
    const after = structuredClone(before);
    after.players[0]!.vp += 5;
    after.players[0]!.spent += 12;
    const events = diffStateToFx(before, after, 'ko');
    expect(events).toContainEqual(expect.objectContaining({ text: '+5 승점', at: player }));
    expect(events).toContainEqual(expect.objectContaining({ text: '-£12', at: player }));
    expect(events.filter((e) => e.kind === 'coin-fly')).toHaveLength(1);
  });

  it('prefers a round banner to a turn banner and animates income payouts', () => {
    const before = move(initial());
    before.players[0]!.incomeSpace = 14;
    const events = diffStateToFx(before, move(before), 'ko');
    expect(events.filter((e) => e.kind === 'banner')).toMatchObject([{ variant: 'round', title: '운하 시대 · 2라운드' }]);
    expect(events).toContainEqual(expect.objectContaining({ kind: 'coin-fly', amount: 2, to: player }));
  });

  it('plays through two eras, giving era and game over banners precedence over round and turn', () => {
    let before = initial();
    let eras = 0;
    for (let i = 0; i < 100 && !before.gameOver; i++) {
      const after = move(before);
      const events = diffStateToFx(before, after, 'en');
      if (before.era !== after.era) {
        eras++;
        expect(events.filter((e) => e.kind === 'banner')).toMatchObject([
          { variant: 'era', title: 'Rail Era Begins', subtitle: '1830 – 1870' },
        ]);
        expect(diffStateToFx(before, after, 'ko').at(-1)).toMatchObject({ title: '철도 시대 개막' });
      }
      if (after.gameOver) expect(events.at(-1)).toMatchObject({ variant: 'gameover', title: 'Game Over' });
      before = after;
    }
    expect(eras).toBe(1);
    expect(before.gameOver).toBe(true);
  });
});

describe('FX positions', () => {
  it.each([
    ['0:0', '0:1', true], ['0:3', '0:3', false], ['0:3', '0:2', false], ['0:3', '0:5', false],
    ['1:0', '2:1', false], ['m:4:false', 'm:5:false', true], ['m:4:false', 'm:5:true', false],
    ['m:5:true', 'm:6:false', true], ['m:5:false', 'other:6:false', false],
  ] as const)('maps %s to %s', (from, to, expected) => {
    expect(isForwardStep(from, to)).toBe(expected);
  });

  it('uses the printed centers of slots, links, merchant beer and both columns of market cubes', () => {
    expect(slotCenter({ locationId: 'birmingham', slotIndex: 2 })).toEqual({ x: 748, y: 749 });
    expect(boardPoint({ kind: 'link', linkId: oxford.id })).toEqual(LINK_SHAPES.find((l) => l.id === oxford.id)!.mid);
    const beer = boardPoint({ kind: 'merchant', locationId: 'oxford', slotIndex: 1 });
    expect(beer.x).toBeCloseTo(930.82, 2);
    expect(beer.y).toBeCloseTo(963.53, 2);
    expect(marketCenter('coal', 0)).toEqual({ x: 1177, y: 98 });
    expect(marketCenter('iron', 3)).toEqual({ x: 1223, y: 476 });
    expect(marketCenter('iron', IRON_MARKET.prices.length)).toEqual({ x: 1188, y: 604 });
  });

  it.each([
    ['stoke-on-trent', 0, 1, 2], ['belper', 2, 0, 1], ['derby', 2, 0, 1], ['coalbrookdale', 2, 0, 1], ['coventry', 2, 0, 1],
  ] as const)('stacks the three slots of %s one over two', (locationId, top, left, right) => {
    const at = (slotIndex: number) => slotCenter({ locationId, slotIndex });
    expect(at(left).y).toBe(at(right).y);
    expect(at(right).x - at(left).x).toBeGreaterThanOrEqual(SLOT);
    expect(at(left).y - at(top).y).toBeGreaterThanOrEqual(SLOT);
    expect(at(top).x).toBe((at(left).x + at(right).x) / 2);
  });

  it('keeps every town clear of the others', () => {
    const boxes = Object.entries(BOXES);
    const touching = boxes.flatMap(([a, p], i) => boxes.slice(i + 1).flatMap(([b, q]) =>
      p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height ? [`${a} and ${b}`] : []));
    expect(touching).toEqual([]);
  });

  it('projects through the nested pan and zoom transform, with a root SVG fallback', () => {
    const matrix = { a: 2, b: 0.5, c: -0.5, d: 2, e: 10, f: -10 };
    const group = { getScreenCTM: () => matrix };
    const svg = { querySelector: () => group, getScreenCTM: () => null } as unknown as SVGSVGElement;
    expect(projectPoint({ x: 30, y: 40 }, boardMatrix(svg)!)).toEqual({ x: 50, y: 85 });
    expect(boardMatrix({ ...svg, querySelector: () => null } as SVGSVGElement)).toBeNull();
    expect(boardMatrix(null)).toBeNull();
  });
});

describe('tokens on the map', () => {
  it('keeps every boat and engine clear of the towns, the merchants and one another', () => {
    for (const link of LINK_SHAPES) {
      expect(clearanceOf(link, LINK_SHAPES.filter((other) => other !== link)), link.id).toBeGreaterThanOrEqual(4);
      expect(link.scale, link.id).toBeGreaterThanOrEqual(0.85);
    }
  });
});

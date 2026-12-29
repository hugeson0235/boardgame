import { describe, expect, it } from 'vitest';
import {
  BUILD_LOCATIONS, LINKS, createInitialState, isConnectedToMerchantIcon,
  type BoardTile, type BrassState, type LinkId,
} from '@boardgame/game-brass-birmingham';
import { BOXES, LINK_SHAPES } from '../components/board/geometry';
import { eventTarget, eventTargetPoint } from './fxTypes';
import { computeNetworkOverlay } from './networkReach';

const initial = () => createInitialState({
  variant: 'standard',
  players: [
    { id: 'p1', displayName: 'Ada', color: 'red' },
    { id: 'p2', displayName: 'Henry', color: 'purple' },
  ],
}, 'network');
const mill: BoardTile = {
  id: 'worcester:0', locationId: 'worcester', slotIndex: 0, ownerId: 'p1',
  industry: 'cotton', level: 1, flipped: false, resources: 0,
};
const link = (id: LinkId, ownerId = 'p1') => ({ id, ownerId });
const mine = (state: BrassState) => computeNetworkOverlay(state, 'p1', 'network');
const coal = (state: BrassState) => computeNetworkOverlay(state, null, 'coal');
const empty = { activeLocations: new Set(), activeLinks: new Set(), reachableMerchants: new Set() };

describe('network reach', () => {
  it('leaves an empty board unlit in either mode', () => {
    expect(mine(initial())).toEqual({ mode: 'network', playerId: 'p1', ...empty });
    expect(coal(initial())).toEqual({ mode: 'coal', playerId: null, ...empty });
  });

  it('shows only owned sites for isolated tiles, including flipped industries', () => {
    const state = initial();
    state.boardTiles.push({ ...mill, flipped: true });
    expect(mine(state).activeLocations).toEqual(new Set(['worcester']));
    expect(computeNetworkOverlay(state, 'p2', 'network')).toMatchObject(empty);
    expect(computeNetworkOverlay(state, null, 'network')).toMatchObject(empty);
    expect(computeNetworkOverlay(state, 'p1', 'off')).toMatchObject(empty);
    expect(coal(state)).toMatchObject(empty);
  });

  it('distinguishes owned canal endpoints from a shared path to two trading posts', () => {
    const state = initial();
    state.links.push(link('burton-on-trent-walsall'), link('birmingham-walsall', 'p2'),
      link('birmingham-oxford', 'p2'), link('oxford-redditch', 'p2'), link('gloucester-redditch', 'p2'));
    state.merchants.forEach((space) => { space.type = 'any'; });
    const before = structuredClone(state);
    expect(mine(state)).toMatchObject({
      activeLocations: new Set(['burton-on-trent', 'walsall']),
      activeLinks: new Set(['burton-on-trent-walsall']),
      reachableMerchants: new Set(['oxford', 'gloucester']),
    });
    expect(state).toEqual(before);
  });

  it('finds a merchant from a tile alone across another player’s rails', () => {
    const state = initial();
    state.era = 'rail';
    state.boardTiles.push(mill);
    state.links.push(link('birmingham-worcester', 'p2'), link('birmingham-redditch', 'p2'),
      link('gloucester-redditch', 'p2'), link('belper-leek'));
    state.merchants.find((space) => space.locationId === 'gloucester')!.type = 'cotton';
    expect(mine(state)).toMatchObject({
      activeLocations: new Set(['worcester', 'belper', 'leek']),
      activeLinks: new Set(['belper-leek']),
      reachableMerchants: new Set(['gloucester']),
    });
  });

  it('counts a blank owned endpoint and an unstaffed post for coal, but neither for sales', () => {
    const state = initial();
    state.links.push(link('coalbrookdale-shrewsbury'), link('derby-nottingham'));
    state.merchants.find((space) => space.locationId === 'shrewsbury')!.type = 'blank';
    expect(mine(state).activeLocations).toEqual(new Set(['coalbrookdale', 'shrewsbury', 'derby', 'nottingham']));
    expect(mine(state).reachableMerchants.size).toBe(0);
    expect(coal(state).reachableMerchants).toEqual(new Set(['shrewsbury', 'nottingham']));
    expect(coal(state).activeLocations).toEqual(new Set(['coalbrookdale', 'derby']));
  });

  it('traverses the third arm of a shared canal and excludes detached links', () => {
    const state = initial();
    state.links.push(link('kidderminster-worcester'), link('gloucester-worcester', 'p2'),
      link('dudley-kidderminster', 'p2'), link('cannock-stafford'));
    const reach = coal(state);
    expect(reach.activeLocations).toEqual(new Set(['kidderminster', 'worcester', 'farm-south', 'dudley']));
    expect(reach.activeLinks).toEqual(new Set(['kidderminster-worcester', 'gloucester-worcester', 'dudley-kidderminster']));
    expect(reach.reachableMerchants).toEqual(new Set(['gloucester']));
    for (const { id } of BUILD_LOCATIONS) {
      expect(reach.activeLocations.has(id)).toBe(isConnectedToMerchantIcon(state, id));
    }
    expect(computeNetworkOverlay(state, 'p2', 'coal').activeLinks).toEqual(reach.activeLinks);
  });

  it('includes every placed rail in a connected graph with cycles, without lighting unbuilt lines', () => {
    const state = initial();
    state.era = 'rail';
    state.links = LINKS.filter((l) => l.era !== 'canal').map(({ id }, i) => link(id, i % 2 ? 'p1' : 'p2'));
    expect(coal(state).activeLinks).toEqual(new Set(state.links.map((l) => l.id)));
    expect(coal(state).activeLocations).toEqual(new Set(BUILD_LOCATIONS.map((city) => city.id)));
    expect(coal(state).reachableMerchants.size).toBe(5);
  });
});

describe('action focus on the board', () => {
  it('uses the same city center for construction, sale and demolition', () => {
    const { cx: x, cy: y } = BOXES.worcester;
    expect(eventTarget({ kind: 'build', locationId: 'worcester', tile: mill, overbuild: false }))
      .toEqual({ kind: 'city', locationId: 'worcester', point: { x, y } });
    expect(eventTargetPoint({ kind: 'sell', tiles: [mill] })).toEqual({ x, y });
    expect(eventTargetPoint({ kind: 'demolish', tiles: [mill] })).toEqual({ x, y });
  });

  it('focuses on the visible midpoint of the first placed link', () => {
    const linkId = 'kidderminster-worcester';
    const point = LINK_SHAPES.find((shape) => shape.id === linkId)!.mid;
    expect(eventTarget({ kind: 'network', linkIds: [linkId, 'gloucester-worcester'] }))
      .toEqual({ kind: 'link', linkId, point });
  });

  it('keeps the camera still for unlocated events', () => {
    expect(eventTargetPoint({ kind: 'network', linkIds: [] })).toBeNull();
    expect(eventTargetPoint({ kind: 'build', locationId: 'unknown', tile: mill, overbuild: false })).toBeNull();
    expect(eventTargetPoint({ kind: 'demolish', tiles: [] })).toBeNull();
    expect(eventTargetPoint({ kind: 'sell', tiles: [{ industry: 'cotton', level: 1 }] })).toBeNull();
    expect(eventTargetPoint({ kind: 'loan' })).toBeNull();
  });
});

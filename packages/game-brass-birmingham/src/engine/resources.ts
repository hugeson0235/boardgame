import { advanceIncomeSpace } from '../data/income.js';
import { COAL_MARKET, IRON_MARKET, buyPrice, sellPrice } from '../data/markets.js';
import { tileDefinition } from '../data/tiles.js';
import { distances, isConnectedToMerchantIcon, type Origin } from './network.js';
import { check, playerById, spend, type Turn } from './rules.js';
import type { BoardTile, BrassState, MerchantSpace, ResourceChoice } from './types.js';

export function flipTile(turn: Turn, tile: BoardTile): void {
  const owner = playerById(turn.state, tile.ownerId);
  tile.flipped = true;
  owner.incomeSpace = advanceIncomeSpace(owner.incomeSpace, tileDefinition(tile.industry, tile.level).incomeAdvance);
  turn.events.push({ type: 'tile_flipped', payload: { tileId: tile.id, playerId: owner.id, incomeSpace: owner.incomeSpace } });
}

function consumeTile(turn: Turn, id: string): void {
  const tile = turn.state.boardTiles.find(t => t.id === id)!;
  tile.resources--;
  if (tile.resources === 0) flipTile(turn, tile);
}

export function checkSources(sources: string[] | undefined, max: number): void {
  check(sources === undefined || (Array.isArray(sources) && sources.length <= max &&
    sources.every(id => typeof id === 'string')), 'SOURCE_COUNT', 'Unexpected resource sources');
}

function choose(
  turn: Turn, resource: ResourceChoice['resource'], sources: string[], source?: string, cost = 0,
): string {
  check(sources.length, 'NO_SOURCE', `No available ${resource} source`);
  check(source !== undefined || sources.length === 1 || turn.preview,
    'CHOOSE_SOURCE', `Select a ${resource} source`);
  const selected = source ?? sources[0]!;
  check(sources.includes(selected), 'INVALID_SOURCE', `Illegal ${resource} source`);
  turn.choices.push({ resource, sources, selected, cost });
  return selected;
}

export function coalSources(state: BrassState, from: Origin): string[] {
  const network = distances(state, from);
  let closest = Infinity;
  const mines: string[] = [];
  for (const tile of state.boardTiles) {
    if (tile.industry !== 'coal' || tile.flipped || !tile.resources) continue;
    const distance = network.get(tile.locationId);
    if (distance === undefined || distance > closest) continue;
    if (distance < closest) {
      mines.length = 0;
      closest = distance;
    }
    mines.push(tile.id);
  }
  if (!mines.length && isConnectedToMerchantIcon(state, from)) return ['market'];
  return mines;
}
export function ironSources(state: BrassState): string[] {
  const works = state.boardTiles.filter(t => t.industry === 'iron' && !t.flipped && t.resources > 0);
  return works.length ? works.map(t => t.id) : ['market'];
}
export function beerSources(
  state: BrassState, playerId: string, from: Origin, merchant?: MerchantSpace,
): string[] {
  const network = distances(state, from);
  const ids = state.boardTiles.filter(t => t.industry === 'brewery' && !t.flipped && t.resources &&
    (t.ownerId === playerId || network.has(t.locationId))).map(t => t.id);
  if (merchant?.beer && merchant.type !== 'blank' && network.has(merchant.locationId)) ids.push(merchant.id);
  return ids;
}

/** Recompute sources after every cube, even when a build needs two. */
export function consumeMineral(
  turn: Turn, resource: 'coal' | 'iron', from: Origin, source?: string,
): void {
  const state = turn.state;
  const isCoal = resource === 'coal';
  const sources = isCoal ? coalSources(state, from) : ironSources(state);
  const market = isCoal ? COAL_MARKET : IRON_MARKET;
  const key = isCoal ? 'coalMarket' : 'ironMarket';
  const price = sources[0] === 'market' ? buyPrice(market, state[key]) : 0;
  const selected = choose(turn, resource, sources, source, price);
  if (selected !== 'market') {
    consumeTile(turn, selected);
  } else {
    spend(turn.player, price);
    if (state[key]) state[key]--;
  }
}

/** The caller can award a bonus only if the specific merchant barrel was used. */
export function consumeBeer(turn: Turn, from: Origin, source?: string, merchant?: MerchantSpace): boolean {
  const sources = beerSources(turn.state, turn.player.id, from, merchant);
  const selected = choose(turn, 'beer', sources, source);
  if (merchant?.id === selected) {
    merchant.beer--;
    return true;
  }
  consumeTile(turn, selected);
  return false;
}

export function sellToMarket(turn: Turn, tile: BoardTile): void {
  const { state, player } = turn;
  if (tile.industry !== 'coal' && tile.industry !== 'iron') return;
  if (tile.industry === 'coal' && !isConnectedToMerchantIcon(state, tile.locationId)) return;
  const market = tile.industry === 'coal' ? COAL_MARKET : IRON_MARKET;
  const key = tile.industry === 'coal' ? 'coalMarket' : 'ironMarket';
  while (tile.resources && state[key] < market.prices.length) {
    player.money += sellPrice(market, state[key]);
    state[key]++;
    tile.resources--;
  }
  if (!tile.resources) flipTile(turn, tile);
}

import { BUILD_LOCATIONS, LINKS, LINK_LIMIT } from '../data/board.js';
import type { Card } from '../data/cards.js';
import { resourcesPlaced } from '../data/tiles.js';
import { hasNetwork, isInPlayerNetwork } from './network.js';
import { checkSources, consumeBeer, consumeMineral, sellToMarket } from './resources.js';
import { check, nextTile, spend, type Turn } from './rules.js';
import type { BoardTile, BrassState, BuildAction, NetworkAction } from './types.js';

function canReplaceOpponent(state: BrassState, tile: BoardTile): boolean {
  if (tile.industry !== 'iron' && tile.industry !== 'coal') return false;
  return !(tile.industry === 'coal' ? state.coalMarket : state.ironMarket) &&
    !state.boardTiles.some(t => t.industry === tile.industry && t.resources > 0);
}

export function build(turn: Turn, action: BuildAction, card: Card): void {
  const { player, state } = turn;
  const { locationId, slotIndex, industry, coalSources, ironSources } = action;
  const location = BUILD_LOCATIONS.find(l => l.id === locationId);
  check(location && Number.isInteger(slotIndex) && location.slots[slotIndex]?.includes(industry),
    'SLOT', 'Industry does not match this slot');
  if (card.type === 'location' || card.type === 'wild-location') {
    check('region' in location && (card.type === 'wild-location' || card.locationId === locationId),
      'LOCATION_CARD', 'A matching named city is required');
  } else {
    check(card.type === 'wild-industry' || card.industries.includes(industry),
      'INDUSTRY_CARD', 'Industry does not match the card');
    check(!hasNetwork(state, player.id) || isInPlayerNetwork(state, player.id, locationId),
      'NETWORK', 'Build must be in your network');
  }

  const def = nextTile(player, industry);
  check(state.era === 'canal' ? def.canalEraBuildable : def.railEraBuildable,
    'ERA', 'This level is unavailable in this era');
  const here = state.boardTiles.filter(t => t.locationId === locationId);
  const old = here.find(t => t.slotIndex === slotIndex);
  if (old) {
    check(old.industry === industry && old.level < def.level,
      'OVERBUILD_LEVEL', 'Overbuild with a higher level of the same industry');
    check(old.ownerId === player.id || canReplaceOpponent(state, old),
      'OVERBUILD_OWNER', 'Cannot replace this opponent tile');
  } else {
    const openSingle = location.slots.some((slot, i) =>
      slot.length === 1 && slot[0] === industry && !here.some(t => t.slotIndex === i));
    check(location.slots[slotIndex]!.length === 1 || !openSingle,
      'SINGLE_SLOT', 'Use an available single-industry slot first');
  }
  check(state.era !== 'canal' || !here.some(t => t !== old && t.ownerId === player.id),
    'CANAL_LIMIT', 'Only one of your industries per city in the Canal Era');

  checkSources(coalSources, def.coal);
  checkSources(ironSources, def.iron);
  spend(player, def.cost);
  if (old) state.boardTiles.splice(state.boardTiles.indexOf(old), 1);
  for (let i = 0; i < def.coal; i++) consumeMineral(turn, 'coal', locationId, coalSources?.[i]);
  for (let i = 0; i < def.iron; i++) consumeMineral(turn, 'iron', locationId, ironSources?.[i]);
  player.mat[industry].shift();
  const tile: BoardTile = {
    id: `${locationId}:${slotIndex}`, locationId, slotIndex, industry, ownerId: player.id,
    level: def.level, flipped: false, resources: resourcesPlaced(def, state.era),
  };
  state.boardTiles.push(tile);
  sellToMarket(turn, tile);
}

export function network(turn: Turn, action: NetworkAction): void {
  const { player, state } = turn;
  const { linkIds, coalSources, beerSources } = action;
  const rail = state.era === 'rail';
  check(Array.isArray(linkIds) && (linkIds.length === 1 || (rail && linkIds.length === 2)),
    'LINK_COUNT', 'Only Rail allows a second link');
  const double = linkIds.length === 2;
  check(state.links.filter(l => l.ownerId === player.id).length + linkIds.length <= LINK_LIMIT,
    'LINK_LIMIT', 'Out of link tiles');
  checkSources(coalSources, rail ? linkIds.length : 0);
  checkSources(beerSources, double ? 1 : 0);
  spend(player, double ? 15 : rail ? 5 : 3);
  for (const [i, id] of linkIds.entries()) {
    const link = LINKS.find(l => l.id === id);
    check(link && (link.era === 'both' || link.era === state.era), 'LINK_ERA', 'Unavailable link');
    check(!state.links.some(l => l.id === id), 'OCCUPIED_LINK', 'Link already built');
    check(!hasNetwork(state, player.id) || link.endpoints.some(x => isInPlayerNetwork(state, player.id, x)),
      'NETWORK', 'Link must touch your network');
    state.links.push({ id, ownerId: player.id });
    if (rail) consumeMineral(turn, 'coal', link.endpoints, coalSources?.[i]);
    if (i === 1) consumeBeer(turn, link.endpoints, beerSources?.[0]);
  }
}

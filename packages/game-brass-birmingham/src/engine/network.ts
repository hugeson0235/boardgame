import { LINK_BY_ID, MERCHANT_LOCATIONS, type LocationId } from '../data/board.js';
import type { BrassState } from './types.js';

export type Origin = LocationId | readonly LocationId[];

export function hasNetwork(state: BrassState, playerId: string): boolean {
  return state.boardTiles.some(t => t.ownerId === playerId) || state.links.some(l => l.ownerId === playerId);
}

export function isInPlayerNetwork(state: BrassState, playerId: string, location: LocationId): boolean {
  return state.boardTiles.some(t => t.ownerId === playerId && t.locationId === location) ||
    state.links.some(l => l.ownerId === playerId && LINK_BY_ID[l.id].endpoints.includes(location));
}

// Traversal uses all owners' placed links. A newly built rail has several
// distance-zero endpoints. A three-ended link still counts as just one hop.
export function distances(state: BrassState, from: Origin): Map<LocationId, number> {
  const queue = typeof from === 'string' ? [from] : [...from];
  const result = new Map(queue.map(id => [id, 0]));
  const remaining = new Set(state.links.map(l => LINK_BY_ID[l.id].endpoints));
  for (const here of queue) {
    for (const edge of remaining) {
      if (!edge.includes(here)) continue;
      remaining.delete(edge);
      for (const there of edge) {
        if (!result.has(there)) {
          result.set(there, result.get(here)! + 1);
          queue.push(there);
        }
      }
    }
  }
  return result;
}
export function shortestLinkDistance(state: BrassState, from: Origin, to: LocationId): number {
  return distances(state, from).get(to) ?? Infinity;
}
export function areConnected(state: BrassState, from: Origin, to: LocationId): boolean {
  return Number.isFinite(shortestLinkDistance(state, from, to));
}
export function isConnectedToMerchantIcon(state: BrassState, from: Origin): boolean {
  const network = distances(state, from);
  return MERCHANT_LOCATIONS.some(m => network.has(m.id));
}
export function connectedMerchants(state: BrassState, from: Origin) {
  const network = distances(state, from);
  return state.merchants.filter(m => m.type !== 'blank' && network.has(m.locationId));
}

import {
  BUILD_LOCATIONS, LINK_BY_ID, MERCHANT_LOCATIONS, connectedMerchants, distances, isInPlayerNetwork,
  type BrassState, type LinkId, type LocationId, type MerchantLocationId,
} from '@boardgame/game-brass-birmingham';

export type NetworkOverlayMode = 'off' | 'network' | 'coal';

export interface NetworkHighlight {
  mode: NetworkOverlayMode;
  playerId: string | null;
  activeLocations: Set<LocationId>;
  activeLinks: Set<LinkId>;
  reachableMerchants: Set<MerchantLocationId>;
}

export function computeNetworkOverlay(
  state: BrassState, playerId: string | null, mode: NetworkOverlayMode,
): NetworkHighlight {
  const result: NetworkHighlight = {
    mode, playerId, activeLocations: new Set(), activeLinks: new Set(), reachableMerchants: new Set(),
  };
  const { activeLocations, activeLinks, reachableMerchants } = result;
  if (mode === 'off') return result;

  if (mode === 'network') {
    if (!playerId) return result;
    for (const { id } of BUILD_LOCATIONS) {
      if (isInPlayerNetwork(state, playerId, id)) activeLocations.add(id);
    }
    // Other players' links can get goods to a merchant, but do not extend our building rights.
    for (const merchant of connectedMerchants(state, [...activeLocations])) {
      reachableMerchants.add(merchant.locationId);
    }
    for (const { id } of MERCHANT_LOCATIONS) {
      if (isInPlayerNetwork(state, playerId, id)) activeLocations.add(id);
    }
    for (const link of state.links) {
      if (link.ownerId === playerId) activeLinks.add(link.id);
    }
  } else {
    // Coal uses the printed icons, even at a blank post or one without merchant tiles at this player count.
    const reach = distances(state, MERCHANT_LOCATIONS.map((m) => m.id));
    for (const { id } of BUILD_LOCATIONS) {
      if (reach.has(id)) activeLocations.add(id);
    }
    for (const link of state.links) {
      const endpoints = LINK_BY_ID[link.id].endpoints;
      if (!endpoints.some((id) => reach.has(id))) continue;
      activeLinks.add(link.id);
      // Only light up posts served by a placed line. All five icons were distance-zero origins.
      for (const { id } of MERCHANT_LOCATIONS) {
        if (endpoints.includes(id)) reachableMerchants.add(id);
      }
    }
  }
  return result;
}

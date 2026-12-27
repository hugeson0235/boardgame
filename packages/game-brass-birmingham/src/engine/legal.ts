import { BUILD_LOCATIONS, LINKS, LINK_LIMIT } from '../data/board.js';
import { INDUSTRIES } from '../data/i18n.js';
import { tileDefinition } from '../data/tiles.js';
import { previewAction } from './actions.js';
import { connectedMerchants, hasNetwork, isInPlayerNetwork } from './network.js';
import { getCurrentPlayerIds, playerById } from './rules.js';
import type { BrassLegalHints, BrassPlayer, BrassState } from './types.js';

function hintBuilds(state: BrassState, player: BrassPlayer, hints: BrassLegalHints): void {
  const unrestricted = !hasNetwork(state, player.id);
  for (const card of player.hand) {
    for (const location of BUILD_LOCATIONS) {
      if (card.type === 'location' && card.locationId !== location.id) continue;
      if (card.type === 'wild-location' && !('region' in location)) continue;
      if ((card.type === 'industry' || card.type === 'wild-industry') &&
        !unrestricted && !isInPlayerNetwork(state, player.id, location.id)) continue;
      for (const [slotIndex, slot] of location.slots.entries()) {
        for (const industry of slot) {
          if (card.type === 'industry' && !card.industries.includes(industry)) continue;
          const target = { cardId: card.id, locationId: location.id, slotIndex, industry };
          const preview = previewAction(state, player.id, { type: 'build', ...target });
          if (preview) {
            const overbuild = state.boardTiles.some(t => t.locationId === location.id && t.slotIndex === slotIndex);
            hints.builds.push({ ...target, level: player.mat[industry][0]!, overbuild, preview });
          }
        }
      }
    }
  }
  if (hints.builds.length) hints.actions.push('build');
}

function hintLinks(state: BrassState, p: BrassPlayer, hints: BrassLegalHints, cardId: string): void {
  const free = LINKS.filter(l => (l.era === 'both' || l.era === state.era) && !state.links.some(b => b.id === l.id));
  const canDouble = state.era === 'rail' && p.money >= 15 &&
    state.links.filter(l => l.ownerId === p.id).length + 2 <= LINK_LIMIT &&
    state.boardTiles.some(t => t.industry === 'brewery' && t.resources > 0);
  const unrestricted = !hasNetwork(state, p.id);
  const touches = (link: typeof LINKS[number]) => link.endpoints.some(e => isInPlayerNetwork(state, p.id, e));
  for (const first of free) {
    if (!unrestricted && !touches(first)) continue;
    const preview = previewAction(state, p.id, { type: 'network', cardId, linkIds: [first.id] });
    if (!preview) continue;
    hints.networkableLinkIndices.push(LINKS.indexOf(first));
    hints.networks.push({ linkIds: [first.id], preview });
    if (!canDouble) continue;
    for (const second of free) {
      if (second === first || !(touches(second) || second.endpoints.some(e => first.endpoints.includes(e)))) continue;
      const linkIds = [first.id, second.id];
      const double = previewAction(state, p.id, { type: 'network', cardId, linkIds });
      if (double) hints.networks.push({ linkIds, preview: double });
    }
  }
  if (hints.networks.length) hints.actions.push('network');
}

function hintSales(state: BrassState, p: BrassPlayer, hints: BrassLegalHints, cardId: string): void {
  for (const tile of state.boardTiles) {
    if (tile.flipped || tile.ownerId !== p.id) continue;
    for (const merchant of connectedMerchants(state, tile.locationId)) {
      const sale = { tileId: tile.id, merchantId: merchant.id };
      const preview = previewAction(state, p.id, { type: 'sell', cardId, sales: [sale] });
      if (!preview) continue;
      const beerToFlip = tileDefinition(tile.industry, tile.level).beerToFlip;
      hints.sellableTiles.push({ ...sale, beerToFlip, beerSources: preview.resourceChoices[0]?.sources ?? [], preview });
    }
  }
  if (hints.sellableTiles.length) hints.actions.push('sell');
}

export function getLegalHints(state: BrassState, playerId: string): BrassLegalHints {
  const hints: BrassLegalHints = {
    actions: [], builds: [], networks: [], networkableLinkIndices: [], sellableTiles: [],
    developableIndustries: [], developments: [], loan: null, shortfallTileIds: [], canSkipDevelop: false,
  };
  if (getCurrentPlayerIds(state)[0] !== playerId) return hints;
  const player = playerById(state, playerId);
  if (state.pendingDecision?.type === 'shortfall') {
    hints.shortfallTileIds = state.boardTiles.filter(t => t.ownerId === playerId).map(t => t.id);
    if (hints.shortfallTileIds.length) hints.actions.push('sell_shortfall_tile');
    return hints;
  }
  if (state.pendingDecision?.type === 'gloucester-develop') {
    hints.actions.push('gloucester_develop');
    hints.developableIndustries = INDUSTRIES.filter(industry =>
      previewAction(state, playerId, { type: 'gloucester_develop', industry }));
    hints.canSkipDevelop = !!previewAction(state, playerId, { type: 'gloucester_develop', industry: null });
    return hints;
  }
  const cardId = player.hand[0]?.id;
  if (!cardId) return hints;
  hintBuilds(state, player, hints);
  hintLinks(state, player, hints, cardId);
  hintSales(state, player, hints, cardId);
  for (const first of INDUSTRIES) {
    const preview = previewAction(state, playerId, { type: 'develop', cardId, industries: [first] });
    if (!preview) continue;
    hints.developableIndustries.push(first);
    hints.developments.push({ industries: [first], preview });
    for (const second of INDUSTRIES) {
      const industries = [first, second];
      const pair = previewAction(state, playerId, { type: 'develop', cardId, industries });
      if (pair) hints.developments.push({ industries, preview: pair });
    }
  }
  if (hints.developments.length) hints.actions.push('develop');
  hints.loan = previewAction(state, playerId, { type: 'loan', cardId });
  if (hints.loan) hints.actions.push('loan');
  const cardIds = player.hand.slice(0, 3).map(c => c.id);
  if (previewAction(state, playerId, { type: 'scout', cardIds })) hints.actions.push('scout');
  hints.actions.push('pass');
  return hints;
}

import { BUILD_LOCATIONS, LINKS, type BuildLocationId, type LinkId } from '../data/board.js';
import { ALL_CARDS } from '../data/cards.js';
import { INDUSTRIES, type Industry } from '../data/i18n.js';
import { COAL_MARKET, IRON_MARKET } from '../data/markets.js';
import { MERCHANT_TILES, type MerchantType } from '../data/merchants.js';
import { resourcesPlaced, tileDefinition, type PlayerMat } from '../data/tiles.js';
import { check, playerById } from './rules.js';
import { startRail } from './scoring.js';
import type { BrassPlayer, BrassState } from './types.js';

export type SandboxPatch =
  | { type: 'rail' }
  | { type: 'player'; playerId: string; money?: number; vp?: number; incomeSpace?: number;
      hand?: string[]; mat?: Partial<PlayerMat> }
  | { type: 'markets'; coal?: number; iron?: number }
  | { type: 'place_tile'; locationId: BuildLocationId; slotIndex: number; ownerId: string;
      industry: Industry; level: number; flipped?: boolean; resources?: number }
  | { type: 'remove_tile'; tileId: string }
  | { type: 'flip_tile'; tileId: string; flipped?: boolean; resources?: number }
  | { type: 'place_link'; linkId: LinkId; ownerId: string }
  | { type: 'remove_link'; linkId: LinkId }
  | { type: 'merchant'; merchantId: string; merchantType?: MerchantType; beer?: number };

function amount(value: number, max = Number.MAX_SAFE_INTEGER): number {
  check(Number.isSafeInteger(value) && value >= 0 && value <= max, 'SANDBOX_RANGE', 'Value out of bounds');
  return value;
}

// Keep card IDs unique. Return outgoing cards to the bottoms of their piles,
// and exchange a card already in a hand/discard with a main-deck card.
function setHand(state: BrassState, player: BrassPlayer, ids: string[]): void {
  const selected = new Set(ids);
  check(selected.size === ids.length, 'SANDBOX_CARD', 'Duplicate card in hand');
  const hand = ids.map(id => {
    const card = ALL_CARDS.find(c => c.id === id);
    check(card, 'SANDBOX_CARD', 'Unknown card');
    return structuredClone(card);
  });
  for (const card of player.hand) {
    if (card.type === 'wild-location') state.wildLocationDeck.unshift(card);
    else if (card.type === 'wild-industry') state.wildIndustryDeck.unshift(card);
    else state.drawDeck.push(card);
  }
  player.hand = [];
  state.drawDeck = state.drawDeck.filter(c => !selected.has(c.id));
  state.wildLocationDeck = state.wildLocationDeck.filter(c => !selected.has(c.id));
  state.wildIndustryDeck = state.wildIndustryDeck.filter(c => !selected.has(c.id));
  function replacement() {
    const card = state.drawDeck.pop();
    check(card, 'SANDBOX_CARD', 'No spare main card available for an exchange');
    return card;
  }
  for (const seat of state.players) {
    seat.hand = seat.hand.map(c => selected.has(c.id) ? replacement() : c);
    for (const d of seat.discardPile) if (selected.has(d.card.id)) d.card = replacement();
  }
  player.hand = hand;
}

function edit(state: BrassState, patch: SandboxPatch): void {
  switch (patch.type) {
    case 'rail':
      state.variant = 'standard';
      state.gameOver = false;
      startRail(state);
      break;
    case 'player': {
      const p = playerById(state, patch.playerId);
      if (patch.money !== undefined) p.money = amount(patch.money);
      if (patch.vp !== undefined) p.vp = amount(patch.vp);
      if (patch.incomeSpace !== undefined) p.incomeSpace = amount(patch.incomeSpace, 99);
      if (patch.hand) setHand(state, p, patch.hand);
      for (const industry of INDUSTRIES) {
        const levels = patch.mat?.[industry];
        if (!levels) continue;
        for (const level of levels) tileDefinition(industry, level);
        p.mat[industry] = [...levels].sort((a, b) => a - b);
      }
      break;
    }
    case 'markets':
      if (patch.coal !== undefined) state.coalMarket = amount(patch.coal, COAL_MARKET.prices.length);
      if (patch.iron !== undefined) state.ironMarket = amount(patch.iron, IRON_MARKET.prices.length);
      break;
    case 'place_tile': {
      const { locationId, slotIndex, industry, level, ownerId, flipped = false } = patch;
      playerById(state, ownerId);
      const city = BUILD_LOCATIONS.find(l => l.id === locationId);
      check(city && Number.isInteger(slotIndex) && city.slots[slotIndex]?.includes(industry), 'SLOT', 'Invalid slot');
      const id = `${locationId}:${slotIndex}`;
      const capacity = resourcesPlaced(tileDefinition(industry, level), state.era);
      const resources = flipped ? 0 : amount(patch.resources ?? capacity, capacity);
      state.boardTiles = state.boardTiles.filter(t => t.id !== id);
      state.boardTiles.push({ id, locationId, slotIndex, industry, level, ownerId, flipped, resources });
      break;
    }
    case 'remove_tile':
      state.boardTiles = state.boardTiles.filter(t => t.id !== patch.tileId);
      break;
    case 'flip_tile': {
      const t = state.boardTiles.find(t => t.id === patch.tileId);
      check(t, 'SANDBOX_TILE', 'Unknown tile');
      t.flipped = patch.flipped ?? !t.flipped;
      const capacity = resourcesPlaced(tileDefinition(t.industry, t.level), state.era);
      t.resources = t.flipped ? 0 : amount(patch.resources ?? capacity, capacity);
      break;
    }
    case 'place_link':
      playerById(state, patch.ownerId);
      check(LINKS.some(l => l.id === patch.linkId), 'LINK', 'Unknown link');
      state.links = state.links.filter(l => l.id !== patch.linkId);
      state.links.push({ id: patch.linkId, ownerId: patch.ownerId });
      break;
    case 'remove_link':
      state.links = state.links.filter(l => l.id !== patch.linkId);
      break;
    case 'merchant': {
      const m = state.merchants.find(x => x.id === patch.merchantId);
      check(m, 'MERCHANT', 'Unknown merchant space');
      if (patch.merchantType !== undefined) {
        check(MERCHANT_TILES.some(t => t.type === patch.merchantType), 'MERCHANT', 'Invalid merchant');
        m.type = patch.merchantType;
        m.beer = m.type === 'blank' ? 0 : 1;
      }
      if (patch.beer !== undefined) m.beer = amount(patch.beer, m.type === 'blank' ? 0 : 1);
      break;
    }
    default: throw new Error('Unknown sandbox patch');
  }
}

/** Edits are independent, with no action costs, mat removal, income or scoring. */
export function applySandboxPatch(state: BrassState, patch: SandboxPatch | SandboxPatch[]): BrassState {
  const draft = structuredClone(state);
  for (const editPatch of Array.isArray(patch) ? patch : [patch]) edit(draft, editPatch);
  return draft;
}

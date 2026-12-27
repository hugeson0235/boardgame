import { createPrng } from '@boardgame/platform-core';
import { MERCHANT_LOCATIONS } from '../data/board.js';
import { MAIN_DECK, WILD_INDUSTRY_CARDS, WILD_LOCATION_CARDS } from '../data/cards.js';
import { COAL_MARKET, IRON_MARKET } from '../data/markets.js';
import { MERCHANT_TILES } from '../data/merchants.js';
import { createPlayerMat } from '../data/tiles.js';
import { check } from './rules.js';
import type { BrassSetupConfig, BrassState, BrassPlayer, MerchantSpace } from './types.js';

export const HAND_SIZE = 8;
export const ROUNDS_PER_ERA = { 2: 10, 3: 9, 4: 8 };

export function createInitialState(config: BrassSetupConfig, seed: string): BrassState {
  const { players: seats, variant } = config;
  check(variant === 'standard' || variant === 'introductory', 'VARIANT', 'Invalid game variant');
  const count = seats.length;
  check(count === 2 || count === 3 || count === 4, 'PLAYER_COUNT', 'Expected 2–4 players');
  check(seats.every(p => typeof p.id === 'string' && p.id.length > 0) &&
    new Set(seats.map(p => p.id)).size === count, 'PLAYER_ID', 'Player IDs must be unique and nonempty');

  const rng = createPrng(seed);
  const drawDeck = rng.shuffle(MAIN_DECK.filter(c => c.minPlayers <= count));
  const pool = rng.shuffle(MERCHANT_TILES.filter(t => t.minPlayers <= count));
  const merchants: MerchantSpace[] = MERCHANT_LOCATIONS.filter(m => m.activePlayers.includes(count))
    .flatMap(m => Array.from({ length: m.slotCount }, (_, slotIndex) => {
      const { type } = pool.pop()!;
      return { id: `${m.id}:${slotIndex}`, locationId: m.id, slotIndex, type, beer: type === 'blank' ? 0 : 1 };
    }));
  const players = seats.map(({ id, displayName, color, characterId }): BrassPlayer => ({
    id, displayName, color, ...(characterId !== undefined ? { characterId } : {}),
    hand: drawDeck.splice(0, HAND_SIZE),
    discardPile: [{ card: drawDeck.shift()!, isFaceDown: true }],
    money: 17, spent: 0, vp: 0, incomeSpace: 10, mat: createPlayerMat(),
    breakdown: {
      canalLinks: 0, canalIndustries: 0, railLinks: 0, railIndustries: 0,
      merchant: 0, shortfall: 0, introductoryCash: 0, introductoryIncome: 0, introductoryIndustries: 0,
    },
  }));

  return structuredClone({
    variant, seed, players, era: 'canal', round: 1, currentPlayerIndex: 0, actionsRemaining: 1,
    turnOrder: rng.shuffle(players.map(p => p.id)), pendingDecision: null, gameOver: false,
    drawDeck, wildLocationDeck: WILD_LOCATION_CARDS, wildIndustryDeck: WILD_INDUSTRY_CARDS,
    links: [], boardTiles: [], merchants, coalMarket: COAL_MARKET.initial, ironMarket: IRON_MARKET.initial,
  });
}

import {
  WILD_INDUSTRY_CARDS,
  WILD_LOCATION_CARDS,
  getLegalHints,
  type BrassLegalHints,
  type BrassState,
  type MainCard,
  type PublicBrassView,
} from '@boardgame/game-brass-birmingham';

/** Stands in for a card this viewer may not see. Only ever counted, never displayed. */
const HIDDEN_CARD: MainCard = { id: 'hidden', type: 'industry', industries: [], minPlayers: 2 };

/**
 * Fills the gaps of a redacted online view with placeholders, so the board and the engine's own
 * `previewAction` work the same online and offline. Never use the result to advance a game.
 */
export function hydrateView(view: PublicBrassView): BrassState {
  const { drawDeckCount, wildLocationCount, wildIndustryCount, players, ...board } = view;
  return {
    ...board,
    seed: '',
    drawDeck: Array<MainCard>(drawDeckCount).fill(HIDDEN_CARD),
    wildLocationDeck: WILD_LOCATION_CARDS.slice(0, wildLocationCount),
    wildIndustryDeck: WILD_INDUSTRY_CARDS.slice(0, wildIndustryCount),
    players: players.map(({ handCount, discardCount: _, discardPile, hand, ...player }) => ({
      ...player,
      hand: hand ?? Array<MainCard>(handCount).fill(HIDDEN_CARD),
      discardPile: discardPile.map((d) => (d.isFaceDown ? { card: HIDDEN_CARD, isFaceDown: true } : d)),
    })),
  };
}

const EMPTY_HINTS: BrassLegalHints = {
  actions: [], builds: [], networks: [], networkableLinkIndices: [], sellableTiles: [],
  developableIndustries: [], developments: [], shortfallTileIds: [], canSkipDevelop: false, loan: null,
};
export const NO_HINTS = EMPTY_HINTS;

const cache = new WeakMap<BrassState, { playerId: string; hints: BrassLegalHints }>();
export function hintsFor(state: BrassState, playerId: string): BrassLegalHints {
  const hit = cache.get(state);
  if (hit?.playerId === playerId) return hit.hints;
  const hints = getLegalHints(state, playerId);
  cache.set(state, { playerId, hints });
  return hints;
}

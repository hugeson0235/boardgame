import type { ViewerContext } from '@boardgame/platform-core';
import type { BrassState, BrassView, PublicBrassView, PublicPlayer } from './types.js';

export function projectState(state: BrassState, viewer: { kind: 'sandbox' }): BrassState;
export function projectState(state: BrassState, viewer: Exclude<ViewerContext, { kind: 'sandbox' }>): PublicBrassView;
export function projectState(state: BrassState, viewer: ViewerContext): BrassView;
export function projectState(state: BrassState, viewer: ViewerContext): BrassView {
  if (viewer.kind === 'sandbox') return structuredClone(state);
  // The seed would let the viewer reconstruct every draw from the public setup.
  const { seed, drawDeck, wildLocationDeck, wildIndustryDeck, players, ...board } = state;
  return structuredClone({
    ...board,
    drawDeckCount: drawDeck.length,
    wildLocationCount: wildLocationDeck.length,
    wildIndustryCount: wildIndustryDeck.length,
    players: players.map(({ hand, discardPile, ...player }): PublicPlayer => ({
      ...player, handCount: hand.length, discardCount: discardPile.length,
      ...(viewer.kind === 'player' && viewer.playerId === player.id ? { hand } : {}),
      discardPile: discardPile.map(d => d.isFaceDown ? { isFaceDown: true } : { isFaceDown: false, card: d.card }),
    })),
  });
}

import { brassBirminghamGame } from '@boardgame/game-brass-birmingham';
import { createGameRegistry, type GameRegistry } from '@boardgame/platform-core';

/** Registers every bundled game for the platform server. */
export function createDefaultRegistry(): GameRegistry {
  return createGameRegistry().register(brassBirminghamGame);
}

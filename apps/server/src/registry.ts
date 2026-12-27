import * as brassPkg from '@boardgame/game-brass-birmingham';
import { createGameRegistry, type AnyGameDefinition, type GameRegistry } from '@boardgame/platform-core';

/**
 * Registers every bundled game. The Brass engine is looked up dynamically so the server also
 * builds against versions of the package that only export metadata.
 */
export function createDefaultRegistry(): GameRegistry {
  const registry = createGameRegistry();
  const brass = (brassPkg as Record<string, unknown>).brassBirminghamGame as
    | AnyGameDefinition
    | undefined;
  if (brass) registry.register(brass);
  return registry;
}

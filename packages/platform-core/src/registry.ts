import type { BaseGameSetupConfig, GameDefinition, GameId, GameMetadata } from './types.js';

export type AnyGameDefinition = GameDefinition<
  any,
  any,
  any,
  any,
  any
>;

export class GameRegistry {
  private readonly games = new Map<GameId, AnyGameDefinition>();

  register<
    TState,
    TAction,
    TConfig extends BaseGameSetupConfig,
    TView,
    THints,
  >(definition: GameDefinition<TState, TAction, TConfig, TView, THints>): this {
    const id = definition.metadata.id;
    if (this.games.has(id)) {
      throw new Error(`Game '${id}' is already registered`);
    }
    this.games.set(id, definition as AnyGameDefinition);
    return this;
  }

  get(id: GameId): AnyGameDefinition | undefined {
    return this.games.get(id);
  }

  require(id: GameId): AnyGameDefinition {
    const found = this.games.get(id);
    if (!found) {
      throw new Error(`Unknown game '${id}'`);
    }
    return found;
  }

  listMetadata(): GameMetadata[] {
    return Array.from(this.games.values()).map((g) => g.metadata);
  }

  has(id: GameId): boolean {
    return this.games.has(id);
  }
}

export function createGameRegistry(): GameRegistry {
  return new GameRegistry();
}

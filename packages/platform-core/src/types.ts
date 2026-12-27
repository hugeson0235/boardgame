export type GameId = string;

export interface LocalizedText {
  ko: string;
  en: string;
}

export interface GameVariantDef {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
}

export interface GameMetadata {
  id: GameId;
  name: LocalizedText;
  subtitle: LocalizedText;
  description: LocalizedText;
  minPlayers: number;
  maxPlayers: number;
  estimatedMinutes: [number, number];
  variants: GameVariantDef[];
  supportsHotseat: boolean;
  supportsOnline: boolean;
  supportsSandbox: boolean;
  supportsSpectators: boolean;
}

export interface PlayerSeatInput {
  id: string;
  displayName: string;
  color: string;
  characterId?: string;
}

export interface BaseGameSetupConfig {
  variant: string;
  players: PlayerSeatInput[];
  options?: Record<string, unknown>;
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

export interface DomainEvent {
  type: string;
  payload?: Record<string, unknown>;
}

export interface ActionApplyResult<TState> {
  state: TState;
  events: DomainEvent[];
}

export type ViewerContext =
  | { kind: 'player'; playerId: string }
  | { kind: 'spectator' }
  | { kind: 'sandbox' };

export interface GameResultEntry {
  playerId: string;
  rank: number;
  score: number;
  tiebreakers: number[];
  breakdown?: Record<string, unknown>;
}

export interface LoggedAction<TAction = unknown> {
  seq: number;
  playerId: string;
  action: TAction;
  timestamp: string;
}

export interface ReplayDocument<
  TState = unknown,
  TAction = unknown,
  TConfig extends BaseGameSetupConfig = BaseGameSetupConfig,
> {
  formatVersion: 1;
  gameId: GameId;
  seed: string;
  config: TConfig;
  initialSnapshot?: TState;
  actions: LoggedAction<TAction>[];
}

export interface GameDefinition<
  TState = unknown,
  TAction = unknown,
  TConfig extends BaseGameSetupConfig = BaseGameSetupConfig,
  TView = TState,
  THints = unknown,
> {
  readonly metadata: GameMetadata;
  createInitialState(config: TConfig, seed: string): TState;
  validateAction(state: TState, playerId: string, action: TAction): ValidationResult;
  applyAction(state: TState, playerId: string, action: TAction): ActionApplyResult<TState>;
  getLegalHints(state: TState, playerId: string): THints;
  projectState(state: TState, viewer: ViewerContext): TView;
  getCurrentPlayerIds(state: TState): string[];
  isGameOver(state: TState): boolean;
  getResults(state: TState): GameResultEntry[];
}

import type {
  BaseGameSetupConfig,
  DomainEvent,
  GameDefinition,
  LoggedAction,
  ReplayDocument,
} from './types.js';

export interface ReconstructedStep<TState> {
  step: number;
  state: TState;
  events: DomainEvent[];
}

export function createReplayDocument<
  TState,
  TAction,
  TConfig extends BaseGameSetupConfig,
>(params: {
  gameId: string;
  seed: string;
  config: TConfig;
  initialSnapshot?: TState;
  actions?: LoggedAction<TAction>[];
}): ReplayDocument<TState, TAction, TConfig> {
  return {
    formatVersion: 1,
    gameId: params.gameId,
    seed: params.seed,
    config: structuredClone(params.config),
    ...(params.initialSnapshot !== undefined
      ? { initialSnapshot: structuredClone(params.initialSnapshot) }
      : {}),
    actions: params.actions ? structuredClone(params.actions) : [],
  };
}

export function reconstructAt<
  TState,
  TAction,
  TConfig extends BaseGameSetupConfig,
  TView,
  THints,
>(
  def: GameDefinition<TState, TAction, TConfig, TView, THints>,
  doc: ReplayDocument<TState, TAction, TConfig>,
  targetStep: number,
): ReconstructedStep<TState> {
  const clampedStep = Math.max(0, Math.min(targetStep, doc.actions.length));
  let state =
    doc.initialSnapshot !== undefined
      ? structuredClone(doc.initialSnapshot)
      : def.createInitialState(doc.config, doc.seed);
  let lastEvents: DomainEvent[] = [];

  for (let i = 0; i < clampedStep; i++) {
    const entry = doc.actions[i]!;
    const check = def.validateAction(state, entry.playerId, entry.action);
    if (!check.ok) {
      throw new Error(
        `Replay invalid at step ${i + 1} (seq=${entry.seq}, player=${entry.playerId}): [${check.code}] ${check.message}`,
      );
    }
    const applied = def.applyAction(state, entry.playerId, entry.action);
    state = applied.state;
    lastEvents = applied.events;
  }

  return {
    step: clampedStep,
    state,
    events: lastEvents,
  };
}

export function branchSandboxAt<
  TState,
  TAction,
  TConfig extends BaseGameSetupConfig,
  TView,
  THints,
>(
  def: GameDefinition<TState, TAction, TConfig, TView, THints>,
  doc: ReplayDocument<TState, TAction, TConfig>,
  targetStep: number,
): ReplayDocument<TState, TAction, TConfig> {
  const { state } = reconstructAt(def, doc, targetStep);
  return createReplayDocument({
    gameId: doc.gameId,
    seed: doc.seed,
    config: doc.config,
    initialSnapshot: state,
    actions: [],
  });
}

export function exportReplayJson<
  TState,
  TAction,
  TConfig extends BaseGameSetupConfig,
>(doc: ReplayDocument<TState, TAction, TConfig>): string {
  return JSON.stringify(doc, null, 2);
}

export function importReplayJson<
  TState = unknown,
  TAction = unknown,
  TConfig extends BaseGameSetupConfig = BaseGameSetupConfig,
>(raw: string): ReplayDocument<TState, TAction, TConfig> {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid replay JSON: expected an object');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.formatVersion !== 1) {
    throw new Error(`Unsupported replay formatVersion: ${String(obj.formatVersion)}`);
  }
  if (typeof obj.gameId !== 'string' || typeof obj.seed !== 'string') {
    throw new Error('Invalid replay JSON: missing gameId or seed');
  }
  if (!obj.config || typeof obj.config !== 'object') {
    throw new Error('Invalid replay JSON: missing config');
  }
  if (!Array.isArray(obj.actions)) {
    throw new Error('Invalid replay JSON: actions must be an array');
  }
  return obj as unknown as ReplayDocument<TState, TAction, TConfig>;
}

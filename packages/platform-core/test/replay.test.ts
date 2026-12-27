import { describe, expect, it } from 'vitest';
import {
  branchSandboxAt,
  createGameRegistry,
  createPrng,
  createReplayDocument,
  exportReplayJson,
  importReplayJson,
  reconstructAt,
  type BaseGameSetupConfig,
  type GameDefinition,
} from '../src/index.js';

interface CounterState {
  turnIndex: number;
  players: string[];
  scores: Record<string, number>;
  over: boolean;
}

type CounterAction = { type: 'add'; amount: number } | { type: 'finish' };

const counterGame: GameDefinition<CounterState, CounterAction, BaseGameSetupConfig> = {
  metadata: {
    id: 'counter-test',
    name: { ko: '카운터', en: 'Counter' },
    subtitle: { ko: '테스트', en: 'Test' },
    description: { ko: '테스트 게임', en: 'Test game' },
    minPlayers: 2,
    maxPlayers: 4,
    estimatedMinutes: [5, 10],
    variants: [{ id: 'standard', name: { ko: '표준', en: 'Standard' }, description: { ko: '기본', en: 'Default' } }],
    supportsHotseat: true,
    supportsOnline: true,
    supportsSandbox: true,
    supportsSpectators: true,
  },
  createInitialState(config, seed) {
    const rng = createPrng(seed);
    const players = rng.shuffle(config.players.map((p) => p.id));
    return {
      turnIndex: 0,
      players,
      scores: Object.fromEntries(players.map((id) => [id, 0])),
      over: false,
    };
  },
  validateAction(state, playerId, action) {
    if (state.over) return { ok: false, code: 'GAME_OVER', message: 'Game already finished' };
    const current = state.players[state.turnIndex % state.players.length];
    if (current !== playerId) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Not your turn' };
    if (action.type === 'add' && action.amount <= 0) {
      return { ok: false, code: 'INVALID_AMOUNT', message: 'Amount must be positive' };
    }
    return { ok: true };
  },
  applyAction(state, playerId, action) {
    const next = structuredClone(state);
    if (action.type === 'add') {
      next.scores[playerId] = (next.scores[playerId] ?? 0) + action.amount;
      next.turnIndex += 1;
      return { state: next, events: [{ type: 'scored', payload: { playerId, amount: action.amount } }] };
    }
    next.over = true;
    return { state: next, events: [{ type: 'finished' }] };
  },
  getLegalHints() {
    return {};
  },
  projectState(state) {
    return state;
  },
  getCurrentPlayerIds(state) {
    return state.over ? [] : [state.players[state.turnIndex % state.players.length]!];
  },
  isGameOver(state) {
    return state.over;
  },
  getResults(state) {
    return Object.entries(state.scores)
      .sort((a, b) => b[1] - a[1])
      .map(([playerId, score], idx) => ({ playerId, rank: idx + 1, score, tiebreakers: [] }));
  },
};

describe('platform-core PRNG, Registry & ReplayEngine', () => {
  it('produces identical shuffles for the same seed and differs across seeds including 32-bit FNV collisions', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(createPrng('brass-seed-1').shuffle(items)).toEqual(createPrng('brass-seed-1').shuffle(items));
    expect(createPrng('brass-seed-1').shuffle(items)).not.toEqual(createPrng('brass-seed-2').shuffle(items));
    // Known 32-bit FNV-1a collision pair: must produce completely independent ChaCha20 streams!
    const a = Array.from({ length: 8 }, (_, i) => [createPrng('costarring').next(), i][0]);
    const b = Array.from({ length: 8 }, (_, i) => [createPrng('liquid').next(), i][0]);
    expect(a).not.toEqual(b);
    // Distinct long 128-bit seeds differing only in the last character produce distinct streams.
    expect(createPrng('0123456789abcdef0123456789abcdef0').next()).not.toBe(
      createPrng('0123456789abcdef0123456789abcdef1').next(),
    );
  });

  it('registers games uniquely and lists metadata', () => {
    const registry = createGameRegistry();
    registry.register(counterGame);
    expect(registry.has('counter-test')).toBe(true);
    expect(registry.listMetadata()).toHaveLength(1);
    expect(() => registry.register(counterGame)).toThrow();
  });

  it('reconstructs arbitrary steps, branches sandbox, and round-trips JSON', () => {
    const config: BaseGameSetupConfig = {
      variant: 'standard',
      players: [
        { id: 'p1', displayName: 'A', color: 'red' },
        { id: 'p2', displayName: 'B', color: 'yellow' },
      ],
    };
    const initial = counterGame.createInitialState(config, 'seed-42');
    const first = initial.players[0]!;
    const second = initial.players[1]!;

    const doc = createReplayDocument<CounterState, CounterAction, BaseGameSetupConfig>({
      gameId: 'counter-test',
      seed: 'seed-42',
      config,
      actions: [
        { seq: 1, playerId: first, action: { type: 'add', amount: 5 }, timestamp: '2026-12-28T00:00:00Z' },
        { seq: 2, playerId: second, action: { type: 'add', amount: 3 }, timestamp: '2026-12-28T00:00:01Z' },
        { seq: 3, playerId: first, action: { type: 'finish' }, timestamp: '2026-12-28T00:00:02Z' },
      ],
    });

    const step1 = reconstructAt(counterGame, doc, 1);
    expect(step1.state.scores[first]).toBe(5);
    expect(step1.state.scores[second]).toBe(0);

    const step3 = reconstructAt(counterGame, doc, 3);
    expect(step3.state.over).toBe(true);

    const branched = branchSandboxAt(counterGame, doc, 1);
    expect(branched.actions).toHaveLength(0);
    expect(branched.initialSnapshot?.scores[first]).toBe(5);

    const restored = importReplayJson<CounterState, CounterAction, BaseGameSetupConfig>(exportReplayJson(doc));
    expect(reconstructAt(counterGame, restored, 2).state.scores[second]).toBe(3);
  });
});

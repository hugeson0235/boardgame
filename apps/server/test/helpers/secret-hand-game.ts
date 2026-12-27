import {
  createPrng,
  type BaseGameSetupConfig,
  type GameDefinition,
  type GameResultEntry,
} from '@boardgame/platform-core';

/**
 * Turn-based game with secret hands and a secret deck. On your turn you play a card, score its
 * value and draw a replacement; the game ends once every hand is empty.
 */
export interface SecretHandState {
  turn: number;
  order: string[];
  hands: Record<string, string[]>;
  deck: string[];
  played: { playerId: string; card: string }[];
  scores: Record<string, number>;
}

export interface SecretHandView {
  turn: number;
  order: string[];
  hand: string[] | null;
  handCounts: Record<string, number>;
  deckCount: number;
  played: { playerId: string; card: string }[];
  scores: Record<string, number>;
}

export type SecretHandAction = { type: 'play'; card: string } | { type: 'explode' };

export const GAME_ID = 'secret-hand';
const HAND_SIZE = 2;

const cardValue = (card: string) => Number(card.split('-')[1]);
const isOver = (state: SecretHandState) => Object.values(state.hands).every((h) => h.length === 0);
const current = (state: SecretHandState) => state.order[state.turn % state.order.length]!;

export const secretHandGame: GameDefinition<
  SecretHandState,
  SecretHandAction,
  BaseGameSetupConfig,
  SecretHandView,
  { playable: string[] }
> = {
  metadata: {
    id: GAME_ID,
    name: { ko: '비밀 손패', en: 'Secret Hand' },
    subtitle: { ko: '테스트', en: 'Test' },
    description: { ko: '테스트용 게임', en: 'Fixture game' },
    minPlayers: 2,
    maxPlayers: 4,
    estimatedMinutes: [1, 2],
    variants: [
      { id: 'standard', name: { ko: '표준', en: 'Standard' }, description: { ko: '', en: '' } },
      { id: 'short', name: { ko: '짧은', en: 'Short' }, description: { ko: '', en: '' } },
    ],
    supportsHotseat: true,
    supportsOnline: true,
    supportsSandbox: true,
    supportsSpectators: true,
  },
  createInitialState(config, seed) {
    const rng = createPrng(seed);
    const deck = rng.shuffle(Array.from({ length: 40 }, (_, i) => `card-${i + 1}`));
    const order = config.players.map((p) => p.id);
    const hands = Object.fromEntries(order.map((id) => [id, deck.splice(0, HAND_SIZE)]));
    return {
      turn: 0,
      order,
      hands,
      deck: deck.slice(0, config.variant === 'short' ? 0 : order.length),
      played: [],
      scores: Object.fromEntries(order.map((id) => [id, 0])),
    };
  },
  validateAction(state, playerId, action) {
    if (isOver(state)) return { ok: false, code: 'GAME_OVER', message: 'Game over' };
    if (current(state) !== playerId) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Not your turn' };
    if (action.type === 'explode') return { ok: true };
    if (action.type !== 'play' || !state.hands[playerId]!.includes(action.card)) {
      return { ok: false, code: 'CARD_NOT_IN_HAND', message: 'You do not hold this card' };
    }
    return { ok: true };
  },
  applyAction(state, playerId, action) {
    if (action.type === 'explode') {
      state.hands = {};
      throw new Error('engine bug after partial mutation');
    }
    const next = structuredClone(state);
    const hand = next.hands[playerId]!;
    hand.splice(hand.indexOf(action.card), 1);
    next.played.push({ playerId, card: action.card });
    next.scores[playerId]! += cardValue(action.card);
    const drawn = next.deck.shift();
    if (drawn) hand.push(drawn);
    next.turn += 1;
    return {
      state: next,
      events: [
        { type: 'card-played', payload: { playerId, card: action.card } },
        ...(drawn ? [{ type: 'card-drawn', payload: { playerId, card: drawn } }] : []),
      ],
    };
  },
  getLegalHints: (state, playerId) => ({ playable: state.hands[playerId] ?? [] }),
  projectState(state, viewer) {
    const { hands, deck, ...open } = state;
    return {
      ...open,
      hand: viewer.kind === 'player' ? (hands[viewer.playerId] ?? null) : null,
      handCounts: Object.fromEntries(Object.entries(hands).map(([id, hand]) => [id, hand.length])),
      deckCount: deck.length,
    };
  },
  getCurrentPlayerIds: (state) => (isOver(state) ? [] : [current(state)]),
  isGameOver: isOver,
  getResults(state): GameResultEntry[] {
    const scores = Object.entries(state.scores).sort((a, b) => b[1] - a[1]);
    return scores.map(([playerId, score]) => ({
      playerId,
      score,
      rank: 1 + scores.filter(([, other]) => other > score).length,
      tiebreakers: [],
    }));
  },
};

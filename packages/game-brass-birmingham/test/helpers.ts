import { expect } from 'vitest';
import {
  ALL_CARDS, PLAYER_COLORS, RuleError, applyAction, createInitialState, getCurrentPlayerIds,
  resourcesPlaced, tileDefinition, validateAction,
  type BoardTile, type BrassAction, type BrassSetupConfig, type BrassState, type BuildLocationId,
  type Era, type Industry, type LinkId, type MerchantLocationId, type MerchantType,
} from '../src/index.js';

export function config(n = 2, variant: BrassSetupConfig['variant'] = 'standard'): BrassSetupConfig {
  return {
    variant, players: Array.from({ length: n }, (_, i) => ({
      id: 'p' + (i + 1), displayName: 'Seat ' + (i + 1), color: Object.keys(PLAYER_COLORS)[i]!,
    })),
  };
}
export function fixture(era: Era = 'canal', n = 2): BrassState {
  const state = createInitialState(config(n), 'fixture');
  state.era = era;
  state.round = 2;
  state.turnOrder = state.players.map(p => p.id);
  state.actionsRemaining = 2;
  state.players[0]!.money = 100;
  return state;
}
export function current(state: BrassState) {
  return state.players.find(p => p.id === getCurrentPlayerIds(state)[0])!;
}
export function give(state: BrassState, id: string) {
  const card = ALL_CARDS.find(c => c.id === id)!;
  if (!card) throw new Error('Invalid fixture card ' + id);
  const p = current(state);
  p.hand = [structuredClone(card), ...p.hand.filter(c => c.id !== id)].slice(0, 8);
  return id;
}
export function card(state: BrassState) {
  return current(state).hand[0]!.id;
}
export function tile(
  state: BrassState, locationId: BuildLocationId, slotIndex: number, industry: Industry, level: number,
  ownerId = 'p1', options: Partial<Pick<BoardTile, 'resources' | 'flipped'>> = {},
) {
  const def = tileDefinition(industry, level);
  const placed = {
    id: `${locationId}:${slotIndex}`, locationId, slotIndex, ownerId, industry, level,
    flipped: options.flipped ?? false,
    resources: options.flipped ? 0 : options.resources ?? resourcesPlaced(def, state.era),
  };
  state.boardTiles.push(placed);
  return placed.id;
}
export function links(state: BrassState, ...ids: LinkId[]) {
  for (const id of ids) state.links.push({ id, ownerId: 'p2' });
}
export function merchant(
  state: BrassState, locationId: MerchantLocationId, type: MerchantType = 'any', slot = 0,
) {
  const m = state.merchants.find(m => m.locationId === locationId && m.slotIndex === slot)!;
  m.type = type;
  m.beer = type === 'blank' ? 0 : 1;
  return m.id;
}
export function play(state: BrassState, action: BrassAction, id = current(state).id) {
  const before = structuredClone(state);
  expect(validateAction(state, id, action)).toEqual({ ok: true });
  const result = applyAction(state, id, action);
  expect(state).toEqual(before);
  expect(result.state).not.toBe(state);
  return result.state;
}
export function reject(state: BrassState, action: BrassAction, code?: string, id = current(state).id) {
  const before = structuredClone(state);
  const result = validateAction(state, id, action);
  expect(result).toMatchObject({ ok: false, ...(code ? { code } : {}) });
  expect(() => applyAction(state, id, action)).toThrow(RuleError);
  expect(state).toEqual(before);
}
export function pass(state: BrassState) {
  return play(state, { type: 'pass', cardId: card(state) });
}
export function lastTurn(state: BrassState) {
  state.currentPlayerIndex = state.players.length - 1;
  state.actionsRemaining = 1;
}
export function lastCard(state: BrassState) {
  lastTurn(state);
  const last = current(state);
  for (const card of state.drawDeck.splice(0)) last.discardPile.push({ card, isFaceDown: false });
  for (const p of state.players) {
    for (const card of p.hand.splice(p === last ? 1 : 0)) {
      if (card.type === 'location' || card.type === 'industry') p.discardPile.push({ card, isFaceDown: false });
    }
  }
}

import type { DomainEvent } from '@boardgame/platform-core';
import { INDUSTRIES, type Industry } from '../data/i18n.js';
import { tileDefinition } from '../data/tiles.js';
import type { BrassPlayer, BrassState, ResourceChoice } from './types.js';

export class RuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
export function check(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new RuleError(code, message);
}

export function getCurrentPlayerIds(state: BrassState): string[] {
  if (state.gameOver) return [];
  return [state.pendingDecision?.playerId ?? state.turnOrder[state.currentPlayerIndex]!];
}
export function playerById(state: BrassState, id: string): BrassPlayer {
  const player = state.players.find(p => p.id === id);
  check(player, 'UNKNOWN_PLAYER', 'Unknown player');
  return player;
}

export function nextTile(player: BrassPlayer, industry: Industry) {
  check(INDUSTRIES.includes(industry), 'INDUSTRY', 'Unknown industry');
  const level = player.mat[industry][0];
  check(level, 'EMPTY_STACK', 'Industry stack is empty');
  return tileDefinition(industry, level);
}
export function canDevelop(player: BrassPlayer, industry: Industry): boolean {
  return !!player.mat[industry].length && nextTile(player, industry).developable;
}
export function developTile(player: BrassPlayer, industry: Industry): void {
  check(nextTile(player, industry).developable, 'LIGHTBULB', 'This tile cannot be developed');
  player.mat[industry].shift();
}

/** Internal work on a private copy. Never retained in the state or replay. */
export interface Turn {
  state: BrassState;
  player: BrassPlayer;
  events: DomainEvent[];
  preview: boolean;
  choices: ResourceChoice[];
}
export function spend(player: BrassPlayer, amount: number): void {
  check(player.money >= amount, 'FUNDS', 'Insufficient money');
  player.money -= amount;
  player.spent += amount;
}

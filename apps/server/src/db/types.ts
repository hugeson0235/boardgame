import type { GameResultEntry } from '@boardgame/platform-core';

export type RoomMode = 'ranked' | 'casual';
export type RoomStatus = 'lobby' | 'playing' | 'paused' | 'finished';
export type MatchStatus = 'playing' | 'finished';
export type Locale = 'ko' | 'en';

export interface RoomConfig {
  maxPlayers: number;
  options: Record<string, unknown>;
}

export interface FinalScoreEntry extends GameResultEntry {
  displayName: string;
  eloBefore?: number;
  eloAfter?: number;
}

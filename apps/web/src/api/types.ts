import type { GameMetadata, GameResultEntry, PlayerSeatInput } from '@boardgame/platform-core';
import type { BrassLegalHints, PublicBrassView } from '@boardgame/game-brass-birmingham';

// JSON shapes of apps/server. See apps/server/src/rooms/protocol.ts and the route modules.

export type Locale = 'ko' | 'en';
export type RoomMode = 'ranked' | 'casual';
export type RoomStatus = 'lobby' | 'playing' | 'paused' | 'finished';

export interface User {
  id: string;
  email: string | null;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  preferredLocale: Locale;
  hasPassword: boolean;
  createdAt: string;
}
export interface Guest {
  id: string;
  displayName: string;
}
export interface Providers {
  google: boolean;
}

export interface SeatView {
  seatIndex: number;
  playerId: string;
  isGuest: boolean;
  displayName: string;
  color: string;
  characterId: string | null;
  ready: boolean;
  connected: boolean;
}
export interface UndoView {
  requestedBy: string;
  targetSeq: number;
  approvals: string[];
  pending: string[];
}
export interface RoomView {
  id: string;
  code: string;
  gameId: string;
  mode: RoomMode;
  variant: string;
  status: RoomStatus;
  hostId: string;
  maxPlayers: number;
  options: Record<string, unknown>;
  seats: SeatView[];
  playerCount: number;
  spectatorCount: number;
  matchId: string | null;
  undo: UndoView | null;
  createdAt: string;
  updatedAt: string;
}
export interface You {
  id: string;
  displayName: string;
  role: 'player' | 'spectator';
  isHost: boolean;
}
export interface GameView {
  matchId: string;
  seq: number;
  status: RoomStatus;
  reason: 'sync' | 'start' | 'action' | 'undo';
  view: PublicBrassView;
  currentPlayerIds: string[];
  isGameOver: boolean;
  results: GameResultEntry[] | null;
  hints: BrassLegalHints | null;
  eventTypes: string[];
}
export interface ChatView {
  id: string;
  from: { id: string; displayName: string; role: 'player' | 'spectator' };
  text: string;
  timestamp: string;
}
export interface FinalScore extends GameResultEntry {
  displayName: string;
  eloBefore?: number;
  eloAfter?: number;
}

export type ServerMessage =
  | { type: 'room:state'; payload: { room: RoomView; you: You } }
  | { type: 'game:state'; payload: GameView }
  | { type: 'game:over'; payload: { matchId: string; winnerIds: string[]; finalScores: FinalScore[] } }
  | { type: 'undo:request'; payload: UndoView }
  | { type: 'undo:result'; payload: { approved: boolean; reason: 'voted' | 'superseded'; seq: number } }
  | { type: 'chat:history'; payload: { messages: ChatView[] } }
  | { type: 'chat:message'; payload: ChatView }
  | { type: 'room:closed'; payload: { roomId: string } }
  | { type: 'pong'; payload: { serverTime: string } }
  | { type: 'ack'; requestId: string }
  | { type: 'error'; payload: { code: string; message: string }; requestId?: string };

export interface SeatUpdate {
  seatIndex?: number;
  color?: string;
  characterId?: string | null;
  ready?: boolean;
}
export interface ClientPayloads {
  'seat:update': SeatUpdate;
  'game:start': undefined;
  'game:action': { action: object; expectedSeq?: number };
  'undo:request': undefined;
  'undo:vote': { approve: boolean };
  'game:pause': undefined;
  'game:resume': undefined;
  'chat:message': { text: string };
  'spectator:join': undefined;
  ping: undefined;
}

export interface MatchSummary {
  id: string;
  roomId: string;
  gameId: string;
  mode: RoomMode;
  variant: string;
  status: 'playing' | 'finished';
  players: PlayerSeatInput[];
  winnerIds: string[];
  finalScores: FinalScore[] | null;
  startedAt: string;
  finishedAt: string | null;
}
export interface MatchPage {
  matches: MatchSummary[];
  page: number;
  limit: number;
  total: number;
}
export interface PlayerStats {
  userId: string;
  gameId: string;
  rankedPlayed: number;
  rankedWins: number;
  casualPlayed: number;
  casualWins: number;
  eloRating: number;
  bestScore: number | null;
  avgScore: number | null;
  winRate: number;
}
export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  eloRating: number;
  rankedPlayed: number;
  rankedWins: number;
  bestScore: number | null;
  avgScore: number | null;
  winRate: number;
}
export interface UserStats {
  user: Pick<User, 'id' | 'username' | 'displayName' | 'avatarUrl' | 'createdAt'>;
  stats: PlayerStats[];
  recentMatches: MatchSummary[];
}
export type { GameMetadata };

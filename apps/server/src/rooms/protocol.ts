import type { GameResultEntry } from '@boardgame/platform-core';
import { z } from 'zod';
import type { FinalScoreEntry, RoomMode, RoomStatus } from '../db/types.js';

/**
 * WebSocket protocol for /ws/rooms/:roomId. Every frame, both ways, is JSON:
 * `{ type, payload?, requestId? }`. A client message carrying `requestId` is answered with exactly
 * one `ack` or `error` echoing it; without one, only failures are reported.
 */

const token = z.string().regex(/^[#\w-]{1,64}$/);

export const seatUpdateSchema = z.object({
  seatIndex: z.number().int().min(0).optional(),
  color: token.optional(),
  characterId: token.nullable().optional(),
  ready: z.boolean().optional(),
});
export type SeatUpdate = z.infer<typeof seatUpdateSchema>;

const requestId = z.string().max(64).optional();
const empty = z.unknown().optional();

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('seat:update'), requestId, payload: seatUpdateSchema }),
  z.object({ type: z.literal('game:start'), requestId, payload: empty }),
  z.object({
    type: z.literal('game:action'),
    requestId,
    payload: z.object({
      action: z.record(z.unknown()),
      /** Seq the client acted on; if given and outdated, the action is rejected as STALE_STATE. */
      expectedSeq: z.number().int().min(0).optional(),
    }),
  }),
  z.object({ type: z.literal('undo:request'), requestId, payload: empty }),
  z.object({ type: z.literal('undo:vote'), requestId, payload: z.object({ approve: z.boolean() }) }),
  z.object({ type: z.literal('game:pause'), requestId, payload: empty }),
  z.object({ type: z.literal('game:resume'), requestId, payload: empty }),
  z.object({
    type: z.literal('chat:message'),
    requestId,
    payload: z.object({ text: z.string().trim().min(1).max(500) }),
  }),
  z.object({ type: z.literal('spectator:join'), requestId, payload: empty }),
  z.object({ type: z.literal('ping'), requestId, payload: empty }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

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
  /** Seq the match returns to when approved. */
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

export interface GameView {
  matchId: string;
  /** Number of actions applied so far. */
  seq: number;
  status: RoomStatus;
  reason: 'sync' | 'start' | 'action' | 'undo';
  /** `projectState` output for exactly this recipient. */
  view: unknown;
  currentPlayerIds: string[];
  isGameOver: boolean;
  results: GameResultEntry[] | null;
  /** `getLegalHints` output; only sent to a player who may act now. */
  hints: unknown;
  /** Payloads are withheld because engines may put secret information in them. */
  eventTypes: string[];
}

export interface ChatView {
  id: string;
  from: { id: string; displayName: string; role: 'player' | 'spectator' };
  text: string;
  timestamp: string;
}

export type ServerMessage =
  | {
      type: 'room:state';
      payload: {
        room: RoomView;
        you: { id: string; displayName: string; role: 'player' | 'spectator'; isHost: boolean };
      };
    }
  | { type: 'game:state'; payload: GameView }
  | { type: 'game:over'; payload: { matchId: string; winnerIds: string[]; finalScores: FinalScoreEntry[] } }
  | { type: 'undo:request'; payload: UndoView }
  | { type: 'undo:result'; payload: { approved: boolean; reason: 'voted' | 'superseded'; seq: number } }
  | { type: 'chat:history'; payload: { messages: ChatView[] } }
  | { type: 'chat:message'; payload: ChatView }
  | { type: 'room:closed'; payload: { roomId: string } }
  | { type: 'pong'; payload: { serverTime: string } }
  | { type: 'ack'; requestId: string }
  | { type: 'error'; payload: { code: string; message: string }; requestId?: string | undefined };

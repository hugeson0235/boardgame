import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  createReplayDocument,
  reconstructAt,
  type AnyGameDefinition,
  type BaseGameSetupConfig,
  type DomainEvent,
  type GameRegistry,
  type LoggedAction,
  type ViewerContext,
} from '@boardgame/platform-core';
import type { FastifyBaseLogger } from 'fastify';
import type { Identity } from '../auth/session.js';
import type { MatchCompletion, Repositories } from '../db/repositories.js';
import type { MatchRow, PlayerStatsRow, RoomRow, RoomSeatRow } from '../db/schema.js';
import type { FinalScoreEntry, RoomMode } from '../db/types.js';
import { AppError, isUniqueViolation } from '../lib/errors.js';
import { Mutex } from '../lib/mutex.js';
import { INITIAL_ELO, updateElo } from './elo.js';
import type {
  ChatView,
  ClientMessage,
  GameView,
  RoomView,
  SeatUpdate,
  ServerMessage,
  UndoView,
} from './protocol.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const DEFAULT_COLORS = ['red', 'yellow', 'purple', 'white', 'blue', 'green', 'orange', 'black'];
const CHAT_HISTORY_LIMIT = 100;
const STALE_LOBBY_MS = 24 * 60 * 60 * 1000;

export interface CreateRoomInput {
  gameId: string;
  mode: RoomMode;
  variant?: string | undefined;
  maxPlayers?: number | undefined;
  options: Record<string, unknown>;
}

export interface RoomClient {
  readonly identity: Identity;
  /** Watches with the spectator projection even when holding a seat. */
  forceSpectator: boolean;
  send(message: ServerMessage): void;
  close(): void;
}

interface ActiveMatch {
  row: MatchRow;
  actions: LoggedAction[];
  state: unknown;
}

interface PendingUndo {
  requestedBy: string;
  targetSeq: number;
  approvals: Set<string>;
  /** Opponents connected when the vote began; all of them must approve. */
  pending: Set<string>;
}

interface RoomRuntime {
  room: RoomRow;
  seats: RoomSeatRow[];
  game: AnyGameDefinition;
  match: ActiveMatch | null;
  clients: Set<RoomClient>;
  undo: PendingUndo | null;
  chat: ChatView[];
  /** Every read-modify-write of this room runs inside this mutex. */
  mutex: Mutex;
  closed: boolean;
}

export class RoomManager {
  private readonly runtimes = new Map<string, RoomRuntime>();
  private readonly loading = new Map<string, Promise<RoomRuntime>>();
  /** Stats are read, recomputed and written back, across rooms that may share players. */
  private readonly statsMutex = new Mutex();
  private isShuttingDown = false;

  constructor(
    private readonly repos: Repositories,
    private readonly registry: GameRegistry,
    private readonly log: FastifyBaseLogger,
  ) {}

  // --- lifecycle --------------------------------------------------------------------------------

  /** Restores every unfinished room after a restart by replaying its action log. */
  async hydrate(): Promise<void> {
    await this.repos.resetConnections();
    await this.repos.deleteStaleLobbies(new Date(Date.now() - STALE_LOBBY_MS));
    for (const room of await this.repos.listRoomsByStatus(['lobby', 'playing', 'paused'])) {
      try {
        await this.load(room.id);
      } catch (err) {
        this.log.error({ err, roomId: room.id }, 'Could not restore room');
      }
    }
  }

  async shutdown(): Promise<void> {
    this.isShuttingDown = true;
    const runtimes = [...this.runtimes.values()];
    for (const rt of runtimes) for (const client of rt.clients) client.close();
    await Promise.all(runtimes.map((rt) => rt.mutex.idle()));
  }

  /** Immediately disconnects active WebSocket clients for a revoked/logged-out user session. */
  disconnectUser(userId: string, sessionTokenHash?: string): void {
    for (const rt of this.runtimes.values()) {
      for (const client of [...rt.clients]) {
        if (client.identity.kind !== 'user' || client.identity.id !== userId) continue;
        if (sessionTokenHash && client.identity.sessionTokenHash && client.identity.sessionTokenHash !== sessionTokenHash) {
          continue;
        }
        client.close();
      }
    }
  }

  private async load(roomId: string): Promise<RoomRuntime> {
    const active = this.runtimes.get(roomId);
    if (active) return active;
    let promise = this.loading.get(roomId);
    if (!promise) {
      promise = this.loadFromDatabase(roomId).finally(() => this.loading.delete(roomId));
      this.loading.set(roomId, promise);
    }
    return promise;
  }

  private async loadFromDatabase(roomId: string): Promise<RoomRuntime> {
    const room = await this.repos.findRoom(roomId);
    const game = room && this.registry.get(room.gameId);
    if (!room || !game) throw roomNotFound();
    const seats = await this.repos.listSeats(roomId);
    const row = await this.repos.findMatchByRoom(roomId);
    let match: ActiveMatch | null = null;
    if (row) {
      const replay = await this.repos.getReplay(row);
      const { state } = reconstructAt(game, replay, replay.actions.length);
      match = { row, actions: replay.actions, state };
    }
    const rt = newRuntime(room, seats, game, match);
    // Finished rooms are immutable; they are only kept in memory while someone is watching.
    if (room.status !== 'finished') this.runtimes.set(roomId, rt);
    return rt;
  }

  private exclusive<T>(rt: RoomRuntime, fn: () => T | Promise<T>): Promise<T> {
    return rt.mutex.run(() => {
      if (rt.closed) throw roomNotFound();
      return fn();
    });
  }

  // --- REST-facing operations -------------------------------------------------------------------

  listRooms(): RoomView[] {
    return [...this.runtimes.values()]
      .filter((rt) => rt.room.status !== 'finished')
      .map(toRoomView)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getRoom(roomId: string): Promise<RoomView> {
    return toRoomView(await this.load(roomId));
  }

  async createRoom(host: Identity, input: CreateRoomInput): Promise<RoomView> {
    const game = this.registry.get(input.gameId);
    if (!game) throw new AppError(400, 'UNKNOWN_GAME', `Unknown game '${input.gameId}'`);
    const { metadata } = game;
    if (!metadata.supportsOnline) {
      throw new AppError(400, 'ONLINE_NOT_SUPPORTED', 'This game cannot be played online');
    }
    const variant = input.variant ?? metadata.variants[0]?.id ?? 'standard';
    if (!metadata.variants.some((v) => v.id === variant)) {
      throw new AppError(400, 'UNKNOWN_VARIANT', `Unknown variant '${variant}'`);
    }
    const maxPlayers = input.maxPlayers ?? metadata.maxPlayers;
    if (maxPlayers < metadata.minPlayers || maxPlayers > metadata.maxPlayers) {
      throw new AppError(
        400,
        'INVALID_PLAYER_COUNT',
        `maxPlayers must be between ${metadata.minPlayers} and ${metadata.maxPlayers}`,
      );
    }
    assertMaySit(input.mode, host);

    const now = new Date();
    for (let attempt = 0; ; attempt++) {
      const room: RoomRow = {
        id: `room_${randomUUID()}`,
        code: generateCode(),
        gameId: input.gameId,
        mode: input.mode,
        variant,
        status: 'lobby',
        hostUserId: host.id,
        configJson: { maxPlayers, options: input.options },
        createdAt: now,
        updatedAt: now,
      };
      const seats = [newSeat(room.id, 0, host, DEFAULT_COLORS[0]!)];
      try {
        await this.repos.createRoom(room, seats);
      } catch (err) {
        if (isUniqueViolation(err) && attempt < 5) continue;
        throw err;
      }
      const rt = newRuntime(room, seats, game, null);
      this.runtimes.set(room.id, rt);
      return toRoomView(rt);
    }
  }

  /** Accepts an invite code (any case) or a room id. Joining again is a no-op. */
  async joinRoom(identity: Identity, codeOrId: string): Promise<RoomView> {
    const byCode = await this.repos.findRoomByCode(codeOrId.toUpperCase());
    const rt = await this.load(byCode?.id ?? codeOrId);
    return this.exclusive(rt, async () => {
      if (findSeat(rt, identity.id)) return toRoomView(rt);
      assertMaySit(rt.room.mode, identity);
      assertLobby(rt);
      const { maxPlayers } = rt.room.configJson;
      const seatIndex = range(maxPlayers).find((i) => !rt.seats.some((s) => s.seatIndex === i));
      if (seatIndex === undefined) throw new AppError(409, 'ROOM_FULL', 'This room is full');
      const color = DEFAULT_COLORS.find((c) => !rt.seats.some((s) => s.color === c)) ?? `color-${seatIndex}`;
      const seat = newSeat(rt.room.id, seatIndex, identity, color);
      seat.connected = isConnected(rt, identity.id);
      await this.saveSeats(rt, [...rt.seats, seat]);
      this.broadcastRoom(rt);
      return toRoomView(rt);
    });
  }

  /**
   * In the lobby this frees the seat (passing on the host role, or closing an emptied room). Once a
   * match has started the seat is kept, so the player can return.
   */
  async leaveRoom(identity: Identity, roomId: string): Promise<{ closed: boolean }> {
    const rt = await this.load(roomId);
    return this.exclusive(rt, async () => {
      if (!findSeat(rt, identity.id)) throw notSeated();
      if (rt.room.status !== 'lobby') {
        for (const client of rt.clients) if (client.identity.id === identity.id) client.close();
        return { closed: false };
      }
      const seats = rt.seats.filter((s) => s.playerId !== identity.id);
      if (seats.length === 0) {
        await this.repos.deleteRoom(roomId);
        rt.closed = true;
        this.runtimes.delete(roomId);
        for (const client of rt.clients) {
          client.send({ type: 'room:closed', payload: { roomId } });
          client.close();
        }
        return { closed: true };
      }
      const hostUserId = rt.room.hostUserId === identity.id ? seats[0]!.playerId : rt.room.hostUserId;
      await this.saveSeats(rt, seats, hostUserId);
      this.broadcastRoom(rt);
      return { closed: false };
    });
  }

  // --- WebSocket-facing operations --------------------------------------------------------------

  /**
   * Resolves the room before the socket is accepted. The returned handle queues `connect`
   * synchronously, so messages handled afterwards always run after the client is registered.
   */
  async open(roomId: string) {
    const rt = await this.load(roomId);
    return {
      canSpectate: rt.game.metadata.supportsSpectators,
      isSeated: (playerId: string) => findSeat(rt, playerId) !== undefined,
      connect: (client: RoomClient) => this.exclusive(rt, () => this.connect(rt, client)),
      handle: (client: RoomClient, message: ClientMessage) =>
        this.exclusive(rt, () => this.handleMessage(rt, client, message)),
      disconnect: (client: RoomClient) => rt.mutex.run(() => this.disconnect(rt, client)),
    };
  }

  private async connect(rt: RoomRuntime, client: RoomClient): Promise<void> {
    rt.clients.add(client);
    this.runtimes.set(rt.room.id, rt);
    await this.syncConnected(rt, client.identity.id);
    this.broadcastRoom(rt);
    client.send({ type: 'chat:history', payload: { messages: rt.chat } });
    if (rt.match) client.send({ type: 'game:state', payload: gameViewFor(rt, client, 'sync', []) });
  }

  private async disconnect(rt: RoomRuntime, client: RoomClient): Promise<void> {
    if (!rt.clients.delete(client) || rt.closed || this.isShuttingDown) return;
    await this.syncConnected(rt, client.identity.id);
    this.broadcastRoom(rt);
    if (rt.room.status === 'finished' && rt.clients.size === 0) this.runtimes.delete(rt.room.id);
  }

  /** A player counts as connected while at least one of their sockets watches as that player. */
  private async syncConnected(rt: RoomRuntime, playerId: string): Promise<void> {
    const seat = findSeat(rt, playerId);
    const connected = isConnected(rt, playerId);
    if (!seat || seat.connected === connected) return;
    seat.connected = connected;
    await this.repos.setSeatConnected(rt.room.id, playerId, connected);
  }

  private async handleMessage(rt: RoomRuntime, client: RoomClient, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case 'ping':
        return client.send({ type: 'pong', payload: { serverTime: new Date().toISOString() } });
      case 'chat:message':
        return this.chat(rt, client, message.payload.text);
      case 'spectator:join':
        if (!rt.game.metadata.supportsSpectators) throw spectatorsNotSupported();
        client.forceSpectator = true;
        await this.syncConnected(rt, client.identity.id);
        this.broadcastRoom(rt);
        if (rt.match) client.send({ type: 'game:state', payload: gameViewFor(rt, client, 'sync', []) });
        return;
    }
    const playerId = playerIdOf(rt, client);
    if (!playerId) throw notSeated();
    switch (message.type) {
      case 'seat:update':
        return this.updateSeat(rt, playerId, message.payload);
      case 'game:start':
        return this.startGame(rt, playerId);
      case 'game:action':
        return this.applyAction(rt, playerId, message.payload.action, message.payload.expectedSeq);
      case 'undo:request':
        return this.requestUndo(rt, playerId);
      case 'undo:vote':
        return this.voteUndo(rt, playerId, message.payload.approve);
      case 'game:pause':
        return this.setPaused(rt, true);
      case 'game:resume':
        return this.setPaused(rt, false);
    }
  }

  private chat(rt: RoomRuntime, client: RoomClient, text: string): void {
    const entry: ChatView = {
      id: randomUUID(),
      from: {
        id: client.identity.id,
        displayName: client.identity.displayName,
        role: playerIdOf(rt, client) ? 'player' : 'spectator',
      },
      text,
      timestamp: new Date().toISOString(),
    };
    rt.chat = [...rt.chat, entry].slice(-CHAT_HISTORY_LIMIT);
    this.broadcast(rt, { type: 'chat:message', payload: entry });
  }

  private async updateSeat(rt: RoomRuntime, playerId: string, update: SeatUpdate): Promise<void> {
    assertLobby(rt);
    const others = rt.seats.filter((s) => s.playerId !== playerId);
    if (update.seatIndex !== undefined) {
      if (update.seatIndex >= rt.room.configJson.maxPlayers) {
        throw new AppError(400, 'INVALID_SEAT', 'No such seat');
      }
      if (others.some((s) => s.seatIndex === update.seatIndex)) {
        throw new AppError(409, 'SEAT_TAKEN', 'This seat is already taken');
      }
    }
    if (update.color !== undefined && others.some((s) => s.color === update.color)) {
      throw new AppError(409, 'COLOR_TAKEN', 'This color is already taken');
    }
    if (update.characterId && others.some((s) => s.characterId === update.characterId)) {
      throw new AppError(409, 'CHARACTER_TAKEN', 'This character is already taken');
    }
    const defined = Object.fromEntries(Object.entries(update).filter(([, v]) => v !== undefined));
    await this.saveSeats(rt, [...others, { ...findSeat(rt, playerId)!, ...defined }]);
    this.broadcastRoom(rt);
  }

  private async saveSeats(rt: RoomRuntime, seats: RoomSeatRow[], hostUserId = rt.room.hostUserId) {
    const sorted = [...seats].sort((a, b) => a.seatIndex - b.seatIndex);
    const room = { ...rt.room, hostUserId, updatedAt: new Date() };
    await this.repos.saveRoom(room, sorted);
    rt.room = room;
    rt.seats = sorted;
  }

  private async startGame(rt: RoomRuntime, playerId: string): Promise<void> {
    assertLobby(rt);
    if (playerId !== rt.room.hostUserId) {
      throw new AppError(403, 'HOST_ONLY', 'Only the host can start the game');
    }
    const { minPlayers } = rt.game.metadata;
    if (rt.seats.length < minPlayers) {
      throw new AppError(409, 'NOT_ENOUGH_PLAYERS', `At least ${minPlayers} players are required`);
    }
    if (rt.room.mode === 'ranked' && rt.seats.some((s) => s.userId === null)) throw rankedNeedsAccount();
    if (rt.seats.some((s) => !s.ready && s.playerId !== playerId)) {
      throw new AppError(409, 'PLAYERS_NOT_READY', 'Every player must be ready');
    }

    const config: BaseGameSetupConfig = {
      variant: rt.room.variant,
      players: rt.seats.map((s) => ({
        id: s.playerId,
        displayName: s.displayName,
        color: s.color,
        ...(s.characterId ? { characterId: s.characterId } : {}),
      })),
      options: rt.room.configJson.options,
    };
    const seed = randomBytes(16).toString('hex');
    let state: unknown;
    try {
      state = rt.game.createInitialState(config, seed);
    } catch (err) {
      this.log.warn({ err, roomId: rt.room.id }, 'Game setup failed');
      throw new AppError(400, 'GAME_SETUP_FAILED', 'The game could not be set up with these seats and options');
    }

    const startedAt = new Date();
    const row: MatchRow = {
      id: `match_${randomUUID()}`,
      roomId: rt.room.id,
      gameId: rt.room.gameId,
      mode: rt.room.mode,
      variant: rt.room.variant,
      seed,
      configJson: config,
      initialSnapshotJson: null,
      status: 'playing',
      winnerUserIdsJson: null,
      finalScoresJson: null,
      startedAt,
      finishedAt: null,
    };
    await this.repos.startMatch(row);
    rt.match = { row, actions: [], state };
    rt.room = { ...rt.room, status: 'playing', updatedAt: startedAt };
    this.broadcastRoom(rt);
    this.broadcastGame(rt, 'start');
  }

  private async applyAction(
    rt: RoomRuntime,
    playerId: string,
    action: Record<string, unknown>,
    expectedSeq: number | undefined,
  ): Promise<void> {
    const match = requirePlaying(rt);
    if (expectedSeq !== undefined && expectedSeq !== match.actions.length) {
      throw new AppError(409, 'STALE_STATE', 'The game has moved on; review the latest state');
    }

    let next: { state: unknown; events: DomainEvent[] };
    try {
      const check = rt.game.validateAction(match.state, playerId, action);
      if (!check.ok) throw new AppError(422, check.code, check.message);
      // The engine works on a copy, so a throw halfway through cannot corrupt the live state.
      next = rt.game.applyAction(structuredClone(match.state), playerId, action);
    } catch (err) {
      if (err instanceof AppError) throw err;
      this.log.warn({ err, matchId: match.row.id }, 'Engine rejected an action by throwing');
      throw new AppError(422, 'INVALID_ACTION', 'This action could not be applied');
    }

    const entry: LoggedAction = {
      seq: match.actions.length + 1,
      playerId,
      action,
      timestamp: new Date().toISOString(),
    };
    let completion: MatchCompletion | undefined;
    if (rt.game.isGameOver(next.state)) {
      completion = await this.statsMutex.run(async () => {
        const computed = await this.computeCompletion(rt, next.state);
        await this.repos.appendAction(match.row.id, entry, computed);
        return computed;
      });
    } else {
      await this.repos.appendAction(match.row.id, entry);
    }

    // Durable first, then visible: a failed write leaves the room exactly as it was.
    match.state = next.state;
    match.actions.push(entry);
    if (rt.undo) {
      rt.undo = null;
      this.broadcast(rt, {
        type: 'undo:result',
        payload: { approved: false, reason: 'superseded', seq: entry.seq },
      });
    }
    if (completion) {
      const { finishedAt, winnerIds, finalScores } = completion;
      match.row = {
        ...match.row,
        status: 'finished',
        finishedAt,
        winnerUserIdsJson: winnerIds,
        finalScoresJson: finalScores,
      };
      rt.room = { ...rt.room, status: 'finished', updatedAt: finishedAt };
    }
    this.broadcastRoom(rt);
    this.broadcastGame(rt, 'action', next.events);
    if (completion) {
      this.broadcast(rt, {
        type: 'game:over',
        payload: {
          matchId: match.row.id,
          winnerIds: completion.winnerIds,
          finalScores: completion.finalScores,
        },
      });
      if (rt.clients.size === 0) this.runtimes.delete(rt.room.id);
    }
  }

  private async computeCompletion(rt: RoomRuntime, state: unknown): Promise<MatchCompletion> {
    const results = rt.game.getResults(state);
    const { gameId, mode } = rt.room;
    const isRanked = mode === 'ranked';
    const finishedAt = new Date();
    const accountIds = rt.seats.flatMap((s) => (s.userId ? [s.userId] : []));
    const current = new Map((await this.repos.listStats(gameId, accountIds)).map((s) => [s.userId, s]));
    const ratings = new Map([...current].map(([id, s]) => [id, s.eloRating]));
    const newRatings = isRanked ? updateElo(results, ratings) : ratings;

    const stats = results.flatMap((result): PlayerStatsRow[] => {
      if (!accountIds.includes(result.playerId)) return [];
      const before = current.get(result.playerId) ?? emptyStats(result.playerId, gameId);
      const win = result.rank === 1 ? 1 : 0;
      if (!isRanked) {
        return [
          {
            ...before,
            casualPlayed: before.casualPlayed + 1,
            casualWins: before.casualWins + win,
            updatedAt: finishedAt,
          },
        ];
      }
      const rankedPlayed = before.rankedPlayed + 1;
      return [
        {
          ...before,
          rankedPlayed,
          rankedWins: before.rankedWins + win,
          eloRating: newRatings.get(result.playerId)!,
          bestScore: Math.max(before.bestScore ?? result.score, result.score),
          avgScore: ((before.avgScore ?? 0) * before.rankedPlayed + result.score) / rankedPlayed,
          updatedAt: finishedAt,
        },
      ];
    });

    const finalScores = results.map((result): FinalScoreEntry => ({
      ...result,
      displayName: findSeat(rt, result.playerId)?.displayName ?? result.playerId,
      ...(isRanked
        ? {
            eloBefore: ratings.get(result.playerId) ?? INITIAL_ELO,
            eloAfter: newRatings.get(result.playerId)!,
          }
        : {}),
    }));
    return {
      roomId: rt.room.id,
      finishedAt,
      winnerIds: results.filter((r) => r.rank === 1).map((r) => r.playerId),
      finalScores,
      stats,
    };
  }

  private async requestUndo(rt: RoomRuntime, playerId: string): Promise<void> {
    if (rt.room.mode === 'ranked') {
      throw new AppError(403, 'UNDO_FORBIDDEN_IN_RANKED', 'Undo is not allowed in ranked games');
    }
    const match = requirePlaying(rt);
    if (match.actions.length === 0) throw new AppError(409, 'NOTHING_TO_UNDO', 'There is no action to undo');
    if (rt.undo) throw new AppError(409, 'UNDO_PENDING', 'An undo vote is already in progress');
    rt.undo = {
      requestedBy: playerId,
      targetSeq: match.actions.length - 1,
      approvals: new Set([playerId]),
      pending: new Set(
        rt.seats.filter((s) => s.connected && s.playerId !== playerId).map((s) => s.playerId),
      ),
    };
    if (rt.undo.pending.size === 0) return this.performUndo(rt, match);
    this.broadcastRoom(rt);
    this.broadcast(rt, { type: 'undo:request', payload: toUndoView(rt.undo) });
  }

  private async voteUndo(rt: RoomRuntime, playerId: string, approve: boolean): Promise<void> {
    if (rt.room.mode === 'ranked') {
      throw new AppError(403, 'UNDO_FORBIDDEN_IN_RANKED', 'Undo is not allowed in ranked games');
    }
    const match = requirePlaying(rt);
    if (!rt.undo) throw new AppError(409, 'NO_UNDO_PENDING', 'There is no undo vote in progress');
    if (!approve) {
      // Any seated player can veto; the requester uses this to withdraw.
      rt.undo = null;
      this.broadcastRoom(rt);
      this.broadcast(rt, {
        type: 'undo:result',
        payload: { approved: false, reason: 'voted', seq: match.actions.length },
      });
      return;
    }
    rt.undo.pending.delete(playerId);
    rt.undo.approvals.add(playerId);
    if (rt.undo.pending.size === 0) return this.performUndo(rt, match);
    this.broadcastRoom(rt);
  }

  private async performUndo(rt: RoomRuntime, match: ActiveMatch): Promise<void> {
    const targetSeq = match.actions.length - 1;
    // Cleared up front: if anything below fails, players can simply request again.
    rt.undo = null;
    const actions = match.actions.slice(0, targetSeq);
    const { state } = reconstructAt(
      rt.game,
      createReplayDocument<unknown, unknown, BaseGameSetupConfig>({
        gameId: match.row.gameId,
        seed: match.row.seed,
        config: match.row.configJson,
        initialSnapshot: match.row.initialSnapshotJson ?? undefined,
        actions,
      }),
      targetSeq,
    );
    await this.repos.deleteAction(match.row.id, targetSeq + 1);
    match.actions = actions;
    match.state = state;
    this.broadcastRoom(rt);
    this.broadcast(rt, { type: 'undo:result', payload: { approved: true, reason: 'voted', seq: targetSeq } });
    this.broadcastGame(rt, 'undo');
  }

  private async setPaused(rt: RoomRuntime, paused: boolean): Promise<void> {
    if (rt.room.mode === 'ranked') {
      throw new AppError(403, 'PAUSE_FORBIDDEN_IN_RANKED', 'Ranked games cannot be paused');
    }
    const [from, to] = paused ? (['playing', 'paused'] as const) : (['paused', 'playing'] as const);
    if (rt.room.status !== from) throw new AppError(409, 'INVALID_ROOM_STATUS', `The game is not ${from}`);
    const updatedAt = new Date();
    await this.repos.setRoomStatus(rt.room.id, to, updatedAt);
    rt.room = { ...rt.room, status: to, updatedAt };
    this.broadcastRoom(rt);
    this.broadcastGame(rt, 'sync');
  }

  // --- broadcasting -----------------------------------------------------------------------------

  private broadcast(rt: RoomRuntime, message: ServerMessage): void {
    for (const client of rt.clients) client.send(message);
  }

  private broadcastRoom(rt: RoomRuntime): void {
    const room = toRoomView(rt);
    for (const client of rt.clients) {
      client.send({
        type: 'room:state',
        payload: {
          room,
          you: {
            id: client.identity.id,
            displayName: client.identity.displayName,
            role: playerIdOf(rt, client) ? 'player' : 'spectator',
            isHost: client.identity.id === rt.room.hostUserId,
          },
        },
      });
    }
  }

  /** The state is projected separately for every socket; the raw state never leaves this class. */
  private broadcastGame(rt: RoomRuntime, reason: GameView['reason'], events: DomainEvent[] = []): void {
    for (const client of rt.clients) {
      client.send({ type: 'game:state', payload: gameViewFor(rt, client, reason, events) });
    }
  }
}

// --- helpers ------------------------------------------------------------------------------------

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const roomNotFound = () => new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
const notSeated = () => new AppError(403, 'NOT_SEATED', 'Only seated players can do this');
const rankedNeedsAccount = () =>
  new AppError(403, 'RANKED_REQUIRES_ACCOUNT', 'Ranked rooms require a registered account');
export const spectatorsNotSupported = () =>
  new AppError(403, 'SPECTATORS_NOT_SUPPORTED', 'This game does not allow spectators');

function generateCode(): string {
  return range(CODE_LENGTH)
    .map(() => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)])
    .join('');
}

function newRuntime(
  room: RoomRow,
  seats: RoomSeatRow[],
  game: AnyGameDefinition,
  match: ActiveMatch | null,
): RoomRuntime {
  return { room, seats, game, match, clients: new Set(), undo: null, chat: [], mutex: new Mutex(), closed: false };
}

function newSeat(roomId: string, seatIndex: number, who: Identity, color: string): RoomSeatRow {
  return {
    roomId,
    seatIndex,
    playerId: who.id,
    userId: who.kind === 'user' ? who.id : null,
    displayName: who.displayName,
    color,
    characterId: null,
    ready: false,
    connected: false,
  };
}

function emptyStats(userId: string, gameId: string): PlayerStatsRow {
  return {
    userId,
    gameId,
    rankedPlayed: 0,
    rankedWins: 0,
    casualPlayed: 0,
    casualWins: 0,
    eloRating: INITIAL_ELO,
    bestScore: null,
    avgScore: null,
    updatedAt: new Date(),
  };
}

function assertMaySit(mode: RoomMode, identity: Identity): void {
  if (mode === 'ranked' && identity.kind !== 'user') throw rankedNeedsAccount();
}

function assertLobby(rt: RoomRuntime): void {
  if (rt.room.status !== 'lobby') throw new AppError(409, 'GAME_ALREADY_STARTED', 'The game has already started');
}

function requirePlaying(rt: RoomRuntime): ActiveMatch {
  if (rt.room.status === 'paused') throw new AppError(409, 'GAME_PAUSED', 'The game is paused');
  if (rt.room.status === 'finished') throw new AppError(409, 'GAME_FINISHED', 'The game is over');
  if (!rt.match) throw new AppError(409, 'GAME_NOT_STARTED', 'The game has not started');
  return rt.match;
}

const findSeat = (rt: RoomRuntime, playerId: string) => rt.seats.find((s) => s.playerId === playerId);

/** The seat a socket plays for, or null when it watches as a spectator. */
function playerIdOf(rt: RoomRuntime, client: RoomClient): string | null {
  return !client.forceSpectator && findSeat(rt, client.identity.id) ? client.identity.id : null;
}

const isConnected = (rt: RoomRuntime, playerId: string) =>
  [...rt.clients].some((c) => c.identity.id === playerId && !c.forceSpectator);

function toUndoView(undo: PendingUndo): UndoView {
  return {
    requestedBy: undo.requestedBy,
    targetSeq: undo.targetSeq,
    approvals: [...undo.approvals],
    pending: [...undo.pending],
  };
}

function toRoomView(rt: RoomRuntime): RoomView {
  const { room } = rt;
  const spectators = new Set(
    [...rt.clients].filter((c) => !playerIdOf(rt, c)).map((c) => c.identity.id),
  );
  return {
    id: room.id,
    code: room.code,
    gameId: room.gameId,
    mode: room.mode,
    variant: room.variant,
    status: room.status,
    hostId: room.hostUserId,
    maxPlayers: room.configJson.maxPlayers,
    options: room.configJson.options,
    seats: rt.seats.map((s) => ({
      seatIndex: s.seatIndex,
      playerId: s.playerId,
      isGuest: s.userId === null,
      displayName: s.displayName,
      color: s.color,
      characterId: s.characterId,
      ready: s.ready,
      connected: s.connected,
    })),
    playerCount: rt.seats.length,
    spectatorCount: spectators.size,
    matchId: rt.match?.row.id ?? null,
    undo: rt.undo ? toUndoView(rt.undo) : null,
    createdAt: room.createdAt.toISOString(),
    updatedAt: room.updatedAt.toISOString(),
  };
}

function gameViewFor(
  rt: RoomRuntime,
  client: RoomClient,
  reason: GameView['reason'],
  events: DomainEvent[],
): GameView {
  const match = rt.match!;
  const playerId = playerIdOf(rt, client);
  const viewer: ViewerContext = playerId ? { kind: 'player', playerId } : { kind: 'spectator' };
  const isGameOver = rt.game.isGameOver(match.state);
  const currentPlayerIds = rt.game.getCurrentPlayerIds(match.state);
  const canAct = playerId !== null && rt.room.status === 'playing' && currentPlayerIds.includes(playerId);
  return {
    matchId: match.row.id,
    seq: match.actions.length,
    status: rt.room.status,
    reason,
    view: rt.game.projectState(match.state, viewer),
    currentPlayerIds,
    isGameOver,
    results: isGameOver ? rt.game.getResults(match.state) : null,
    hints: canAct ? rt.game.getLegalHints(match.state, playerId) : null,
    eventTypes: events.map((e) => e.type),
  };
}

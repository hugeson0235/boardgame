import { randomUUID } from 'node:crypto';
import type { BaseGameSetupConfig, LoggedAction, ReplayDocument } from '@boardgame/platform-core';
import { createReplayDocument } from '@boardgame/platform-core';
import { and, asc, count, desc, eq, gt, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from './client.js';
import {
  matchActions,
  matches,
  oauthAccounts,
  playerStats,
  roomSeats,
  rooms,
  sessions,
  users,
  type MatchActionRow,
  type MatchRow,
  type PlayerStatsRow,
  type RoomRow,
  type RoomSeatRow,
  type UserRow,
} from './schema.js';
import type { FinalScoreEntry, Locale, MatchStatus, RoomMode, RoomStatus } from './types.js';

type Write = BatchItem<'sqlite'>;

export interface MatchFilter {
  gameId?: string;
  mode?: RoomMode;
  status?: MatchStatus;
  userId?: string;
  limit: number;
  offset: number;
}

export interface MatchCompletion {
  roomId: string;
  finishedAt: Date;
  winnerIds: string[];
  finalScores: FinalScoreEntry[];
  /** Complete replacement rows, computed by the caller while holding the stats lock. */
  stats: PlayerStatsRow[];
}

export type Repositories = ReturnType<typeof createRepositories>;

export function createRepositories(db: Db) {
  /** Applies all writes in one transaction. */
  async function atomic(writes: Write[]): Promise<void> {
    if (writes.length > 0) await db.batch(writes as [Write, ...Write[]]);
  }

  const first = <T>(rows: T[]): T | null => rows[0] ?? null;

  const newUser = (input: {
    email: string | null;
    username: string;
    displayName: string;
    passwordHash?: string;
    avatarUrl?: string | null;
  }): UserRow => ({
    id: `usr_${randomUUID()}`,
    email: input.email,
    username: input.username,
    displayName: input.displayName,
    passwordHash: input.passwordHash ?? null,
    avatarUrl: input.avatarUrl ?? null,
    preferredLocale: 'ko',
    createdAt: new Date(),
  });

  const newOAuthAccount = (userId: string, provider: string, providerAccountId: string) => ({
    id: `oauth_${randomUUID()}`,
    userId,
    provider,
    providerAccountId,
    createdAt: new Date(),
  });

  return {
    // --- users & identities -------------------------------------------------------------------
    async createUser(input: {
      email: string;
      username: string;
      displayName: string;
      passwordHash: string;
    }): Promise<UserRow> {
      const user = newUser(input);
      await db.insert(users).values(user);
      return user;
    },

    async findUserById(id: string) {
      return first(await db.select().from(users).where(eq(users.id, id)));
    },

    /** Emails are stored lowercased; pass a lowercased address. */
    async findUserByEmail(email: string) {
      return first(await db.select().from(users).where(eq(users.email, email)));
    },

    async findUserByUsername(username: string) {
      return first(
        await db.select().from(users).where(sql`lower(${users.username}) = lower(${username})`),
      );
    },

    async updateUser(
      id: string,
      patch: { displayName?: string | undefined; preferredLocale?: Locale | undefined },
    ): Promise<UserRow> {
      const rows = await db.update(users).set(patch).where(eq(users.id, id)).returning();
      return rows[0]!;
    },

    async findUserByOAuth(provider: string, providerAccountId: string) {
      const rows = await db
        .select({ user: users })
        .from(oauthAccounts)
        .innerJoin(users, eq(users.id, oauthAccounts.userId))
        .where(
          and(
            eq(oauthAccounts.provider, provider),
            eq(oauthAccounts.providerAccountId, providerAccountId),
          ),
        );
      return rows[0]?.user ?? null;
    },

    async createOAuthUser(input: {
      email: string | null;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      provider: string;
      providerAccountId: string;
    }): Promise<UserRow> {
      const user = newUser(input);
      await atomic([
        db.insert(users).values(user),
        db.insert(oauthAccounts).values(newOAuthAccount(user.id, input.provider, input.providerAccountId)),
      ]);
      return user;
    },

    async linkOAuthAccount(input: {
      userId: string;
      provider: string;
      providerAccountId: string;
      avatarUrl: string | null;
      revokeCredentials: boolean;
    }): Promise<void> {
      await atomic([
        db
          .insert(oauthAccounts)
          .values(newOAuthAccount(input.userId, input.provider, input.providerAccountId)),
        db
          .update(users)
          .set({
            avatarUrl: input.avatarUrl,
            ...(input.revokeCredentials ? { passwordHash: null } : {}),
          })
          .where(eq(users.id, input.userId)),
        ...(input.revokeCredentials
          ? [db.delete(sessions).where(eq(sessions.userId, input.userId))]
          : []),
      ]);
    },

    // --- sessions -----------------------------------------------------------------------------
    async createSession(row: typeof sessions.$inferInsert): Promise<void> {
      await db.insert(sessions).values(row);
    },

    async findUserBySessionToken(tokenHash: string, now: Date) {
      const rows = await db
        .select({ user: users })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));
      return rows[0]?.user ?? null;
    },

    async deleteSession(tokenHash: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },

    async deleteExpiredSessions(now: Date): Promise<void> {
      await db.delete(sessions).where(lt(sessions.expiresAt, now));
    },

    // --- rooms & seats ------------------------------------------------------------------------
    async createRoom(room: RoomRow, seats: RoomSeatRow[]): Promise<void> {
      await atomic([db.insert(rooms).values(room), db.insert(roomSeats).values(seats)]);
    },

    async findRoom(id: string) {
      return first(await db.select().from(rooms).where(eq(rooms.id, id)));
    },

    async findRoomByCode(code: string) {
      return first(await db.select().from(rooms).where(eq(rooms.code, code)));
    },

    async listRoomsByStatus(statuses: RoomStatus[]) {
      return db.select().from(rooms).where(inArray(rooms.status, statuses)).orderBy(desc(rooms.createdAt));
    },

    async listSeats(roomId: string) {
      return db
        .select()
        .from(roomSeats)
        .where(eq(roomSeats.roomId, roomId))
        .orderBy(asc(roomSeats.seatIndex));
    },

    /** Rewrites the seating plan and room row together, so seat swaps never trip unique keys. */
    async saveRoom(room: RoomRow, seats: RoomSeatRow[]): Promise<void> {
      await atomic([
        db.update(rooms).set(room).where(eq(rooms.id, room.id)),
        db.delete(roomSeats).where(eq(roomSeats.roomId, room.id)),
        db.insert(roomSeats).values(seats),
      ]);
    },

    async setRoomStatus(roomId: string, status: RoomStatus, updatedAt: Date): Promise<void> {
      await db.update(rooms).set({ status, updatedAt }).where(eq(rooms.id, roomId));
    },

    async setSeatConnected(roomId: string, playerId: string, connected: boolean): Promise<void> {
      await db
        .update(roomSeats)
        .set({ connected })
        .where(and(eq(roomSeats.roomId, roomId), eq(roomSeats.playerId, playerId)));
    },

    async resetConnections(): Promise<void> {
      await db.update(roomSeats).set({ connected: false }).where(eq(roomSeats.connected, true));
    },

    async deleteRoom(roomId: string): Promise<void> {
      await db.delete(rooms).where(eq(rooms.id, roomId));
    },

    async deleteStaleLobbies(before: Date): Promise<void> {
      await db.delete(rooms).where(and(eq(rooms.status, 'lobby'), lt(rooms.updatedAt, before)));
    },

    // --- matches & actions --------------------------------------------------------------------
    async startMatch(match: MatchRow): Promise<void> {
      await atomic([
        db.insert(matches).values(match),
        db
          .update(rooms)
          .set({ status: 'playing', updatedAt: match.startedAt })
          .where(eq(rooms.id, match.roomId)),
      ]);
    },

    async findMatch(id: string) {
      return first(await db.select().from(matches).where(eq(matches.id, id)));
    },

    async findMatchByRoom(roomId: string) {
      return first(await db.select().from(matches).where(eq(matches.roomId, roomId)));
    },

    async listActions(matchId: string): Promise<LoggedAction[]> {
      const rows: MatchActionRow[] = await db
        .select()
        .from(matchActions)
        .where(eq(matchActions.matchId, matchId))
        .orderBy(asc(matchActions.seq));
      return rows.map((row) => ({
        seq: row.seq,
        playerId: row.playerId,
        action: row.actionJson,
        timestamp: row.createdAt.toISOString(),
      }));
    },

    /**
     * Appends an action and, when it ended the game, stores results and stats in the same
     * transaction. The unique (match, seq) key makes a double completion impossible.
     */
    async appendAction(matchId: string, entry: LoggedAction, completion?: MatchCompletion): Promise<void> {
      const writes: Write[] = [
        db.insert(matchActions).values({
          id: `act_${randomUUID()}`,
          matchId,
          seq: entry.seq,
          playerId: entry.playerId,
          actionJson: entry.action,
          createdAt: new Date(entry.timestamp),
        }),
      ];
      if (completion) {
        writes.push(
          db
            .update(matches)
            .set({
              status: 'finished',
              finishedAt: completion.finishedAt,
              winnerUserIdsJson: completion.winnerIds,
              finalScoresJson: completion.finalScores,
            })
            .where(eq(matches.id, matchId)),
          db
            .update(rooms)
            .set({ status: 'finished', updatedAt: completion.finishedAt })
            .where(eq(rooms.id, completion.roomId)),
          ...completion.stats.map((row) =>
            db
              .insert(playerStats)
              .values(row)
              .onConflictDoUpdate({ target: [playerStats.userId, playerStats.gameId], set: row }),
          ),
        );
      }
      await atomic(writes);
    },

    async deleteAction(matchId: string, seq: number): Promise<void> {
      await db
        .delete(matchActions)
        .where(and(eq(matchActions.matchId, matchId), eq(matchActions.seq, seq)));
    },

    async listMatches(filter: MatchFilter): Promise<{ matches: MatchRow[]; total: number }> {
      const conditions: SQL[] = [];
      if (filter.gameId) conditions.push(eq(matches.gameId, filter.gameId));
      if (filter.mode) conditions.push(eq(matches.mode, filter.mode));
      if (filter.status) conditions.push(eq(matches.status, filter.status));
      if (filter.userId) {
        conditions.push(
          inArray(
            matches.roomId,
            db
              .select({ roomId: roomSeats.roomId })
              .from(roomSeats)
              .where(eq(roomSeats.playerId, filter.userId)),
          ),
        );
      }
      const where = and(...conditions);
      const [rows, totals] = await Promise.all([
        db
          .select()
          .from(matches)
          .where(where)
          .orderBy(desc(matches.startedAt), desc(matches.id))
          .limit(filter.limit)
          .offset(filter.offset),
        db.select({ total: count() }).from(matches).where(where),
      ]);
      return { matches: rows, total: totals[0]?.total ?? 0 };
    },

    async getReplay(match: MatchRow): Promise<ReplayDocument> {
      return createReplayDocument<unknown, unknown, BaseGameSetupConfig>({
        gameId: match.gameId,
        seed: match.seed,
        config: match.configJson,
        ...(match.initialSnapshotJson !== null ? { initialSnapshot: match.initialSnapshotJson } : {}),
        actions: await this.listActions(match.id),
      });
    },

    // --- stats --------------------------------------------------------------------------------
    async listStats(gameId: string, userIds: string[]): Promise<PlayerStatsRow[]> {
      if (userIds.length === 0) return [];
      return db
        .select()
        .from(playerStats)
        .where(and(eq(playerStats.gameId, gameId), inArray(playerStats.userId, userIds)));
    },

    async listUserStats(userId: string): Promise<PlayerStatsRow[]> {
      return db.select().from(playerStats).where(eq(playerStats.userId, userId)).orderBy(playerStats.gameId);
    },

    /** Public: the display name stands for the player, and the login alias is not given away. */
    async leaderboard(gameId: string, limit: number, offset: number) {
      return db
        .select({
          userId: users.id,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          eloRating: playerStats.eloRating,
          rankedPlayed: playerStats.rankedPlayed,
          rankedWins: playerStats.rankedWins,
          bestScore: playerStats.bestScore,
          avgScore: playerStats.avgScore,
        })
        .from(playerStats)
        .innerJoin(users, eq(users.id, playerStats.userId))
        .where(and(eq(playerStats.gameId, gameId), gt(playerStats.rankedPlayed, 0)))
        .orderBy(desc(playerStats.eloRating), desc(playerStats.rankedWins), asc(users.id))
        .limit(limit)
        .offset(offset);
    },
  };
}

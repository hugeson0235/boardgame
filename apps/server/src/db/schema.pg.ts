import type { BaseGameSetupConfig } from '@boardgame/platform-core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp as pgTimestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  FinalScoreEntry,
  Locale,
  MatchStatus,
  RoomConfig,
  RoomMode,
  RoomStatus,
} from './types.js';

// PostgreSQL counterpart of schema.ts: same tables, columns and JS-side types.

const timestamp = (name: string) => pgTimestamp(name, { withTimezone: true, precision: 3 });

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').unique(),
    username: text('username').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash'),
    avatarUrl: text('avatar_url'),
    preferredLocale: text('preferred_locale').$type<Locale>().notNull().default('ko'),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('users_username_lower_uq').on(sql`lower(${t.username})`)],
);

export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('oauth_accounts_provider_uq').on(t.provider, t.providerAccountId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const rooms = pgTable(
  'rooms',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    gameId: text('game_id').notNull(),
    mode: text('mode').$type<RoomMode>().notNull(),
    variant: text('variant').notNull(),
    status: text('status').$type<RoomStatus>().notNull(),
    /** Participant id of the host: a users.id, or a guest id in casual rooms (hence no FK). */
    hostUserId: text('host_user_id').notNull(),
    configJson: jsonb('config_json').$type<RoomConfig>().notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('rooms_status_idx').on(t.status)],
);

export const roomSeats = pgTable(
  'room_seats',
  {
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    seatIndex: integer('seat_index').notNull(),
    /** Engine player id: equals userId for accounts, the guest id for guests. */
    playerId: text('player_id').notNull(),
    /** Null for guests. */
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    displayName: text('display_name').notNull(),
    color: text('color').notNull(),
    characterId: text('character_id'),
    ready: boolean('ready').notNull().default(false),
    connected: boolean('connected').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.seatIndex] }),
    uniqueIndex('room_seats_player_uq').on(t.roomId, t.playerId),
    index('room_seats_player_idx').on(t.playerId),
  ],
);

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id),
    gameId: text('game_id').notNull(),
    mode: text('mode').$type<RoomMode>().notNull(),
    variant: text('variant').notNull(),
    seed: text('seed').notNull(),
    configJson: jsonb('config_json').$type<BaseGameSetupConfig>().notNull(),
    initialSnapshotJson: jsonb('initial_snapshot_json').$type<unknown>(),
    status: text('status').$type<MatchStatus>().notNull(),
    winnerUserIdsJson: jsonb('winner_user_ids_json').$type<string[]>(),
    finalScoresJson: jsonb('final_scores_json').$type<FinalScoreEntry[]>(),
    startedAt: timestamp('started_at').notNull(),
    finishedAt: timestamp('finished_at'),
  },
  (t) => [
    index('matches_room_idx').on(t.roomId),
    index('matches_history_idx').on(t.status, t.gameId, t.startedAt),
  ],
);

export const matchActions = pgTable(
  'match_actions',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    playerId: text('player_id').notNull(),
    actionJson: jsonb('action_json').$type<unknown>().notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('match_actions_seq_uq').on(t.matchId, t.seq)],
);

export const playerStats = pgTable(
  'player_stats',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    rankedPlayed: integer('ranked_played').notNull().default(0),
    rankedWins: integer('ranked_wins').notNull().default(0),
    casualPlayed: integer('casual_played').notNull().default(0),
    casualWins: integer('casual_wins').notNull().default(0),
    eloRating: integer('elo_rating').notNull().default(1200),
    /** Best and average score cover ranked matches only. */
    bestScore: integer('best_score'),
    avgScore: doublePrecision('avg_score'),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.gameId] }),
    index('player_stats_leaderboard_idx').on(t.gameId, t.eloRating),
  ],
);

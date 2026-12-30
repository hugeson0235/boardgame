import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import type { MatchRow, PlayerStatsRow } from '../db/schema.js';
import { AppError } from '../lib/errors.js';

const RECENT_MATCHES = 10;

const paging = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const matchesQuery = z.object({
  ...paging,
  gameId: z.string().max(64).optional(),
  mode: z.enum(['ranked', 'casual']).optional(),
  userId: z.string().max(64).optional(),
  status: z.enum(['finished', 'playing', 'all']).default('finished'),
});
const leaderboardQuery = z.object({ ...paging, gameId: z.string().max(64).default('brass-birmingham') });
const idParams = z.object({ id: z.string().min(1).max(64) });

/** The seed is deliberately absent: with it, anyone could derive every hidden card. */
function toMatchSummary(match: MatchRow) {
  return {
    id: match.id,
    roomId: match.roomId,
    gameId: match.gameId,
    mode: match.mode,
    variant: match.variant,
    status: match.status,
    players: match.configJson.players,
    winnerIds: match.winnerUserIdsJson ?? [],
    finalScores: match.finalScoresJson,
    startedAt: match.startedAt,
    finishedAt: match.finishedAt,
  };
}

const winRate = (stats: Pick<PlayerStatsRow, 'rankedPlayed' | 'rankedWins'>) =>
  stats.rankedPlayed > 0 ? stats.rankedWins / stats.rankedPlayed : 0;

export function registerMatchRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { repos, sessions } = ctx;

  async function requireMatch(params: unknown): Promise<MatchRow> {
    const match = await repos.findMatch(idParams.parse(params).id);
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    return match;
  }

  app.get('/api/matches', async (request) => {
    const { page, limit, status, ...filter } = matchesQuery.parse(request.query);
    const { matches, total } = await repos.listMatches({
      ...filter,
      ...(status === 'all' ? {} : { status }),
      limit,
      offset: (page - 1) * limit,
    });
    return { matches: matches.map(toMatchSummary), page, limit, total };
  });

  app.get('/api/matches/:id', async (request) => ({
    match: toMatchSummary(await requireMatch(request.params)),
  }));

  app.get('/api/matches/:id/replay', async (request) => {
    const match = await requireMatch(request.params);
    if (match.status !== 'finished') {
      if (match.mode === 'ranked') {
        throw new AppError(403, 'REPLAY_LOCKED', 'Ranked replays are available once the match is finished');
      }
      // A live replay contains the seed and thus every hand, so spectators must not get it.
      const identity = await sessions.resolveIdentity(request.headers.cookie);
      if (!identity || !match.configJson.players.some((p) => p.id === identity.id)) {
        throw new AppError(403, 'REPLAY_PLAYERS_ONLY', 'Only seated players can export a match in progress');
      }
    }
    return repos.getReplay(match);
  });

  app.get('/api/leaderboard', async (request) => {
    const { gameId, page, limit } = leaderboardQuery.parse(request.query);
    const offset = (page - 1) * limit;
    const rows = await repos.leaderboard(gameId, limit, offset);
    return {
      gameId,
      page,
      limit,
      entries: rows.map((row, i) => ({ rank: offset + i + 1, ...row, winRate: winRate(row) })),
    };
  });

  app.get('/api/users/:id/stats', async (request) => {
    const user = await repos.findUserById(idParams.parse(request.params).id);
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    const [stats, recent] = await Promise.all([
      repos.listUserStats(user.id),
      repos.listMatches({ userId: user.id, status: 'finished', limit: RECENT_MATCHES, offset: 0 }),
    ]);
    return {
      // Public, so the login alias stays out of it.
      user: {
        id: user.id,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
      },
      stats: stats.map((row) => ({ ...row, winRate: winRate(row) })),
      recentMatches: recent.matches.map(toMatchSummary),
    };
  });
}

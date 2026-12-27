import type { GameResultEntry } from '@boardgame/platform-core';

export const INITIAL_ELO = 1200;
export const ELO_K = 32;

/**
 * Multiplayer Elo: each player is scored against every opponent (1 win, 0.5 tie, 0 loss) and the
 * summed difference is divided by the number of opponents, so one match moves a rating by at most K.
 */
export function updateElo(
  results: Pick<GameResultEntry, 'playerId' | 'rank'>[],
  ratings: ReadonlyMap<string, number>,
): Map<string, number> {
  const ratingOf = (id: string) => ratings.get(id) ?? INITIAL_ELO;
  return new Map(
    results.map((player) => {
      const own = ratingOf(player.playerId);
      const opponents = results.filter((r) => r.playerId !== player.playerId);
      if (opponents.length === 0) return [player.playerId, own];
      const surplus = opponents.reduce((sum, opponent) => {
        const expected = 1 / (1 + 10 ** ((ratingOf(opponent.playerId) - own) / 400));
        const actual = player.rank < opponent.rank ? 1 : player.rank === opponent.rank ? 0.5 : 0;
        return sum + actual - expected;
      }, 0);
      return [player.playerId, Math.round(own + (ELO_K * surplus) / opponents.length)];
    }),
  );
}

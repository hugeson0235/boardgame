import { useCallback } from 'react';
import { BRASS_BIRMINGHAM_GAME_ID } from '@boardgame/game-brass-birmingham';
import { api } from '../api/client';
import { useT } from '../i18n';
import { useAsync } from '../lib/useAsync';
import { useAuthStore } from '../store/authStore';

const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const score = (value: number | null) => (value === null ? '–' : Math.round(value * 10) / 10);

function MyStats({ userId }: { userId: string }) {
  const t = useT();
  const { data, error } = useAsync(useCallback(() => api.userStats(userId), [userId]));
  if (error) return <p className="text-muted">{error}</p>;
  if (!data) return <p className="text-muted">{t('ui.loading')}</p>;
  const stats = data.stats.find((s) => s.gameId === BRASS_BIRMINGHAM_GAME_ID);
  if (!stats) return <p className="text-muted">{t('lb.noStats')}</p>;
  const rows: [string, string | number][] = [
    [t('lb.elo'), Math.round(stats.eloRating)],
    [t('lb.played'), stats.rankedPlayed],
    [t('lb.wins'), `${stats.rankedWins} (${percent(stats.winRate)})`],
    [t('lb.best'), score(stats.bestScore)],
    [t('lb.avg'), score(stats.avgScore)],
  ];
  return (
    <dl data-testid="my-stats">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between border-t border-line py-2 first:border-0">
          <dt className="text-muted">{label}</dt><dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LeaderboardPage() {
  const t = useT();
  const user = useAuthStore((s) => s.user);
  const { data, error, reload } = useAsync(useCallback(() => api.leaderboard({ gameId: BRASS_BIRMINGHAM_GAME_ID, limit: 100 }), []));
  return (
    <main className="tabletop subpage" data-testid="page-leaderboard">
      <div className="subpage-body max-w-6xl items-start lg:grid-cols-[1fr_18rem]">
        <section className="plaque min-w-0">
          <h1 className="display border-b border-brass/50 px-5 py-4 text-2xl">{t('nav.leaderboard')}</h1>
          <div className="overflow-x-auto">
            {error ? (
              <div className="flex items-center gap-4 p-6 text-muted">{error}<button type="button" className="btn" onClick={reload}>{t('ui.retry')}</button></div>
            ) : !data ? (
              <p className="p-6 text-muted">{t('ui.loading')}</p>
            ) : data.entries.length === 0 ? (
              <p className="p-6 text-muted">{t('lb.empty')}</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('lb.rank')}</th><th>{t('lb.player')}</th>
                    {(['lb.elo', 'lb.played', 'lb.winRate', 'lb.best', 'lb.avg'] as const).map((k) => <th key={k} className="!text-right">{t(k)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={e.userId} className={e.userId === user?.id ? 'text-accent-text' : ''}>
                      <td>{e.rank}</td>
                      <td className="font-medium">{e.displayName} <span className="text-[13px] font-normal text-muted">{e.username}</span></td>
                      <td className="text-right font-semibold">{Math.round(e.eloRating)}</td>
                      <td className="text-right">{e.rankedPlayed}</td>
                      <td className="text-right">{percent(e.winRate)}</td>
                      <td className="text-right">{score(e.bestScore)}</td>
                      <td className="text-right">{score(e.avgScore)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
        <section className="plaque p-5">
          <h2 className="display mb-2 text-lg">{t('lb.mine')}</h2>
          {user ? <MyStats userId={user.id} /> : <p className="text-muted">{t('lb.mineSignIn')}</p>}
        </section>
      </div>
    </main>
  );
}

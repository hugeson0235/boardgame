import { useCallback, useState } from 'react';
import { api } from '../api/client';
import type { MatchSummary, RoomMode } from '../api/types';
import { useLocale, useT } from '../i18n';
import { useAsync } from '../lib/useAsync';
import { toastError, useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

const PAGE_SIZE = 15;

export function HistoryPage() {
  const t = useT();
  const locale = useLocale();
  const navigate = useUiStore((s) => s.navigate);
  const identity = useAuthStore((s) => s.user ?? s.guest);
  const [mode, setMode] = useState<RoomMode | 'all'>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [page, setPage] = useState(1);
  const userId = mineOnly ? identity?.id : undefined;
  const { data, error, reload } = useAsync(useCallback(
    () => api.matches({ page, limit: PAGE_SIZE, ...(mode === 'all' ? {} : { mode }), ...(userId ? { userId } : {}) }),
    [page, mode, userId],
  ));
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  async function openMatch(match: MatchSummary, sandbox: boolean) {
    try {
      const store = useGameStore.getState();
      store.openReplay(await api.replay(match.id));
      if (sandbox) {
        store.goToStep(Infinity);
        store.branchToSandbox();
        navigate({ view: 'play' });
      } else {
        navigate({ view: 'replay', matchId: match.id });
      }
    } catch (err) {
      toastError(err);
    }
  }
  return (
    <main className="tabletop subpage" data-testid="page-history">
      <div className="subpage-body max-w-6xl">
        <section className="plaque min-w-0">
          <div className="flex flex-wrap items-center gap-3 border-b border-brass/50 px-5 py-4">
            <h1 className="display mr-auto text-2xl">{t('nav.history')}</h1>
            {identity && (
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={mineOnly} data-testid="history-mine" onChange={(e) => { setMineOnly(e.target.checked); setPage(1); }} />
                {t('history.mine')}
              </label>
            )}
            <div className="flex gap-1.5" role="radiogroup" aria-label={t('setup.mode')}>
              {(['all', 'ranked', 'casual'] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} className="btn" data-testid={`history-filter-${m}`} onClick={() => { setMode(m); setPage(1); }}>
                  {t(m === 'all' ? 'history.all' : `setup.${m}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            {error ? (
              <div className="flex items-center gap-4 p-6 text-muted">{error}<button type="button" className="btn" onClick={reload}>{t('ui.retry')}</button></div>
            ) : !data ? (
              <p className="p-6 text-muted">{t('ui.loading')}</p>
            ) : data.matches.length === 0 ? (
              <p className="p-6 text-muted">{t('history.empty')}</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr><th>{t('history.finished')}</th><th>{t('setup.mode')}</th><th>{t('history.scores')}</th><th><span className="sr-only">{t('history.actions')}</span></th></tr>
                </thead>
                <tbody>
                  {data.matches.map((match) => (
                    <tr key={match.id} data-testid={`match-${match.id}`}>
                      <td className="whitespace-nowrap">{date.format(new Date(match.finishedAt ?? match.startedAt))}</td>
                      <td>
                        {t(`setup.${match.mode}`)}
                        <div className="text-[13px] text-muted">{t(match.variant === 'introductory' ? 'setup.introductory' : 'setup.standard')}</div>
                      </td>
                      <td>
                        <ol className="flex flex-wrap gap-x-5 gap-y-1">
                          {(match.finalScores ?? []).map((s) => (
                            <li key={s.playerId} className={match.winnerIds.includes(s.playerId) ? 'font-semibold text-accent-text' : ''}>
                              {s.rank}. {s.displayName} <span className="ml-1">{s.score}</span>
                              {s.eloAfter !== undefined && s.eloBefore !== undefined && (
                                <span className="ml-1 text-[13px] font-normal text-muted">
                                  ({s.eloAfter >= s.eloBefore ? '+' : ''}{Math.round(s.eloAfter - s.eloBefore)})
                                </span>
                              )}
                            </li>
                          ))}
                        </ol>
                      </td>
                      <td>
                        <div className="flex justify-end gap-2">
                          <button type="button" className="btn whitespace-nowrap" data-testid="btn-watch-replay" onClick={() => void openMatch(match, false)}>{t('history.replay')}</button>
                          <button type="button" className="btn whitespace-nowrap" data-testid="btn-open-sandbox" onClick={() => void openMatch(match, true)}>{t('history.branch')}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 border-t border-line p-3">
              <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('ui.previous')}</button>
              <span>{t('history.page', { p: page, n: pages })}</span>
              <button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('ui.next')}</button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

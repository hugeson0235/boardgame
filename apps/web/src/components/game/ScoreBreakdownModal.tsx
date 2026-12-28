import type { ScoreBreakdown } from '@boardgame/game-brass-birmingham';
import { incomeLevel } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import { toastError } from '../../store/authStore';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { Medallion } from '../ui/PlayerChip';
import { Modal } from '../ui/Modal';

const CANAL: (keyof ScoreBreakdown)[] = ['canalLinks', 'canalIndustries', 'merchant', 'shortfall'];
const RAIL: (keyof ScoreBreakdown)[] = ['railLinks', 'railIndustries'];
const INTRODUCTORY: (keyof ScoreBreakdown)[] = ['introductoryIndustries', 'introductoryCash', 'introductoryIncome'];

export function ScoreBreakdownModal({ table }: { table: Table }) {
  const t = useT();
  const { scoreboard, showScoreboard, watchLocalReplay, exportReplay, online, disconnect } = useGameStore();
  const navigate = useUiStore((s) => s.navigate);
  if (!scoreboard) return null;
  const isFinal = scoreboard === 'final';
  const { state, results } = table;
  const order = isFinal && results
    ? results.map((r) => r.playerId)
    : [...state.players].sort((a, b) => b.vp - a.vp).map((p) => p.id);
  const players = order.map((id) => state.players.find((p) => p.id === id)!);
  const keys = [
    ...CANAL.slice(0, 2),
    ...(isFinal && state.variant === 'standard' ? RAIL : []),
    ...(state.variant === 'introductory' ? INTRODUCTORY : []),
    ...CANAL.slice(2),
  ];
  // Points edited in the sandbox belong to no category; without this row the sum would look wrong.
  const other = players.map((p) => p.vp - keys.reduce((sum, key) => sum + p.breakdown[key], 0));
  const winners = (results ?? []).filter((r) => r.rank === 1).map((r) => state.players.find((p) => p.id === r.playerId)!.displayName);
  const close = () => showScoreboard(null);

  return (
    <Modal title={t(isFinal ? 'score.final' : 'score.canal')} onClose={close} width="46rem" testId="score-modal">
      {isFinal && winners.length > 0 && (
        <p className="display mb-4 border-y border-brass py-3 text-center text-2xl text-accent-text" data-testid="score-winner">
          {t(winners.length > 1 ? 'score.tie' : 'score.winner', { name: winners.join(', ') })}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('score.category')}</th>
              {players.map((p) => (
                <th key={p.id} className="!text-right"><span className="inline-flex items-center gap-1.5 text-ink"><Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={30} />{p.displayName}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key}><td>{t(`score.${key}`)}</td>{players.map((p) => <td key={p.id} className="text-right">{p.breakdown[key]}</td>)}</tr>
            ))}
            {other.some((n) => n !== 0) && (
              <tr><td>{t('score.other')}</td>{other.map((n, i) => <td key={players[i]!.id} className="text-right">{n}</td>)}</tr>
            )}
            <tr className="text-base font-bold"><td>{t('score.total')}</td>{players.map((p) => <td key={p.id} className="text-right text-accent-text" data-testid={`score-total-${p.id}`}>{p.vp}</td>)}</tr>
            {isFinal && (
              <tr className="text-[13px] text-muted">
                <td>{t('score.tiebreak')}</td>
                {players.map((p) => <td key={p.id} className="text-right">{incomeLevel(p.incomeSpace)}, £{p.money}</td>)}
              </tr>
            )}
            {isFinal && online?.finalScores?.some((s) => s.eloAfter !== undefined) && (
              <tr>
                <td>{t('lb.elo')}</td>
                {players.map((p) => {
                  const entry = online.finalScores!.find((s) => s.playerId === p.id);
                  return <td key={p.id} className="text-right">{Math.round(entry?.eloBefore ?? 0)} → {Math.round(entry?.eloAfter ?? 0)}</td>;
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {!isFinal ? (
          <button type="button" className="btn btn-primary" data-testid="score-continue" onClick={close}>{t('score.continue')}</button>
        ) : (
          <>
            <button type="button" className="btn" data-testid="score-export" onClick={() => exportReplay().catch(toastError)}>{t('table.exportJson')}</button>
            <button
              type="button"
              className="btn"
              data-testid="score-replay"
              onClick={() => {
                close();
                if (online?.game) navigate({ view: 'replay', matchId: online.game.matchId });
                else {
                  watchLocalReplay();
                  navigate({ view: 'replay' });
                }
              }}
            >
              {t('score.watch')}
            </button>
            <button type="button" className="btn btn-primary" data-testid="score-hub" onClick={() => { close(); disconnect(); navigate({ view: 'hub' }); }}>{t('score.hub')}</button>
          </>
        )}
      </div>
    </Modal>
  );
}

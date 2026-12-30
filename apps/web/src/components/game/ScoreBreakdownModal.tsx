import type { ScoreBreakdown } from '@boardgame/game-brass-birmingham';
import { incomeLevel } from '@boardgame/game-brass-birmingham';
import { ChevronRight, Crown } from 'lucide-react';
import { useT } from '../../i18n';
import { toastError } from '../../store/authStore';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { VpHex } from '../board/RightIndustryDock';
import { Medallion } from '../ui/PlayerChip';
import { SteamModal } from '../ui/SteamModal';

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
  // Before the end only the points count, and equal points share a place.
  const rankOf = (id: string, vp: number) => (isFinal && results?.find((r) => r.playerId === id)?.rank) || 1 + players.filter((p) => p.vp > vp).length;

  return (
    <SteamModal title={t(isFinal ? 'score.final' : 'score.canal')} onClose={close} surface="parchment" width="52rem" testId="score-modal">
      {isFinal && winners.length > 0 && (
        <p className="score-winner" data-testid="score-winner">
          <Crown size={30} aria-hidden />
          {t(winners.length > 1 ? 'score.tie' : 'score.winner', { name: winners.join(', ') })}
        </p>
      )}
      <ol className="score-seats">
        {players.map((p) => {
          const rank = rankOf(p.id, p.vp);
          return (
            <li key={p.id} data-rank={rank} data-testid={`score-seat-${p.id}`}>
              <span className="rank" aria-label={t('score.rank', { n: rank })}>{rank}</span>
              <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={46} />
              <span className="who">{p.displayName}</span>
              <span role="img" aria-label={`${t('table.vp')} ${p.vp}`} data-testid={`score-total-${p.id}`}><VpHex value={p.vp} /></span>
            </li>
          );
        })}
      </ol>
      {/* At the end the table is there for whoever asks. Between the eras it is what the page is about. */}
      <details className="score-detail" data-testid="score-detail" open={!isFinal}>
        <summary><ChevronRight size={16} aria-hidden />{t('score.detail')}</summary>
        <div className="min-w-0 overflow-x-auto">
        <table className="score-table">
          <thead>
            <tr>
              <th>{t('score.category')}</th>
              {players.map((p) => (
                <th key={p.id} title={p.displayName}><Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={26} /><span className="sr-only">{p.displayName}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key}><td>{t(`score.${key}`)}</td>{players.map((p) => <td key={p.id}>{p.breakdown[key]}</td>)}</tr>
            ))}
            {other.some((n) => n !== 0) && (
              <tr><td>{t('score.other')}</td>{other.map((n, i) => <td key={players[i]!.id}>{n}</td>)}</tr>
            )}
            <tr className="total"><td>{t('score.total')}</td>{players.map((p) => <td key={p.id}>{p.vp}</td>)}</tr>
            {isFinal && (
              <tr className="note">
                <td>{t('score.tiebreak')}</td>
                {players.map((p) => <td key={p.id}>{incomeLevel(p.incomeSpace)}, £{p.money}</td>)}
              </tr>
            )}
            {isFinal && online?.finalScores?.some((s) => s.eloAfter !== undefined) && (
              <tr>
                <td>{t('lb.elo')}</td>
                {players.map((p) => {
                  const entry = online.finalScores!.find((s) => s.playerId === p.id);
                  return <td key={p.id}>{Math.round(entry?.eloBefore ?? 0)} → {Math.round(entry?.eloAfter ?? 0)}</td>;
                })}
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </details>
      <div className="steam-modal-pills">
        {!isFinal ? (
          <button type="button" className="steam-pill" data-testid="score-continue" onClick={close}>{t('score.continue')}</button>
        ) : (
          <>
            <button type="button" className="steam-pill" data-testid="score-export" onClick={() => exportReplay().catch(toastError)}>{t('table.exportJson')}</button>
            <button
              type="button"
              className="steam-pill"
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
            <button type="button" className="steam-pill steam-pill-red" data-testid="score-hub" onClick={() => { close(); disconnect(); navigate({ view: 'hub' }); }}>{t('score.hub')}</button>
          </>
        )}
      </div>
    </SteamModal>
  );
}

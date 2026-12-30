import { useEffect, useRef } from 'react';
import { Download, FlaskConical, History, Redo2, Undo2, Waypoints } from 'lucide-react';
import { useLocale, useT } from '../../i18n';
import { logText } from '../../lib/log';
import type { NetworkOverlayMode } from '../../lib/networkReach';
import { toastError } from '../../store/authStore';
import { canRedo, canUndo, useGameStore, useLogEntries, type Table } from '../../store/gameStore';
import { Medallion } from '../ui/PlayerChip';
import { ReplayTools } from './ReplayScrubber';

/** Back and forth through a game on this device. Ctrl+Z does the same from anywhere at the table. */
export function UndoRedo() {
  const t = useT();
  const { local, undo, redo } = useGameStore();
  if (!local) return null;
  return (
    <>
      <button type="button" className="btn btn-sm" data-testid="btn-undo" aria-keyshortcuts="Control+Z" disabled={!canUndo(local)} onClick={undo}>
        <Undo2 size={15} aria-hidden />{t('table.undo')}
      </button>
      <button type="button" className="btn btn-sm" data-testid="btn-redo" aria-keyshortcuts="Control+Shift+Z" disabled={!canRedo(local)} onClick={redo}>
        <Redo2 size={15} aria-hidden />{t('table.redo')}
      </button>
    </>
  );
}

export interface LogTools {
  networkMode: NetworkOverlayMode;
  onCycleNetwork(): void;
  /** Plays the turn before this one again, or null when there is none. */
  onReplayTurn: (() => void) | null;
}

/** The record of the game, with what can be done with it above and below. `onLeave` uncovers the map to show the result. */
export function ActionLog({ table, networkMode, onCycleNetwork, onReplayTurn, onLeave }: LogTools & { table: Table; onLeave(): void }) {
  const t = useT();
  const locale = useLocale();
  const entries = useLogEntries();
  const { local, online, goToStep, branchToSandbox, exportReplay } = useGameStore();
  const isHotseat = table.mode === 'hotseat';
  const isCasualSeat = online?.room?.mode === 'casual' && online.you?.role === 'player';
  // The sandbox and the replay have a button of their own for this.
  const canExport = isHotseat || (online !== null && (table.state.gameOver || isCasualSeat));
  const isReplay = table.mode === 'replay';
  const active = isReplay ? local!.step : entries.at(-1)?.seq;
  const activeRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Some browsers return a promise here, which React would mistake for a cleanup function.
    void activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div className="steam-log" data-testid="action-log" data-empty={entries.length === 0}>
      <div className="steam-log-tools">
        {isReplay && <ReplayTools table={table} />}
        <button type="button" className="btn btn-sm wide" aria-keyshortcuts="N" data-testid="btn-network-overlay" data-mode={networkMode}
          onClick={() => { onCycleNetwork(); onLeave(); }}>
          <Waypoints size={15} aria-hidden />{t('board.networkOverlay')}
          <span className="value">{t(`board.network.${networkMode}`)}</span>
        </button>
        {isHotseat && <UndoRedo />}
        {onReplayTurn && (
          <button type="button" className="btn btn-sm wide" data-testid="btn-replay-turn" onClick={() => { onLeave(); onReplayTurn(); }}>
            <History size={15} aria-hidden />{t('table.replayTurn')}
          </button>
        )}
      </div>
      {online && <p className="steam-log-note">{t('log.since')}</p>}
      {entries.length === 0 && <p className="steam-log-note">{t('log.empty')}</p>}
      <ol>
        {entries.map((entry) => {
          const player = table.state.players.find((p) => p.id === entry.playerId);
          const content = (
            <>
              <span className="seq">{entry.seq}</span>
              <Medallion color={player?.color ?? ''} name={player?.displayName ?? '?'} characterId={player?.characterId} size={30} />
              <span className="min-w-0"><b>{player?.displayName}</b> {logText(entry.event, locale)}</span>
            </>
          );
          const isActive = entry.seq === active;
          return (
            <li key={entry.seq} ref={isActive ? activeRow : undefined}>
              {isReplay
                ? <button type="button" aria-current={isActive ? 'step' : undefined} className="entry" onClick={() => goToStep(entry.seq)}>{content}</button>
                : <div className="entry">{content}</div>}
            </li>
          );
        })}
      </ol>
      {(isHotseat || canExport) && (
        <div className="steam-log-tools foot">
          {isHotseat && (
            <button type="button" className="btn btn-sm" data-testid="btn-open-in-sandbox" onClick={branchToSandbox}>
              <FlaskConical size={15} aria-hidden />{t('table.openSandbox')}
            </button>
          )}
          {canExport && (
            <button type="button" className="btn btn-sm" data-testid="btn-export-table" onClick={() => { exportReplay().catch(toastError); }}>
              <Download size={15} aria-hidden />{t('table.exportJson')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

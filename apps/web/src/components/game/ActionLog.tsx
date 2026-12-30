import { useEffect, useRef } from 'react';
import { useLocale, useT } from '../../i18n';
import { logText } from '../../lib/log';
import { useGameStore, useLogEntries, type Table } from '../../store/gameStore';
import { Medallion } from '../ui/PlayerChip';

export function ActionLog({ table }: { table: Table }) {
  const t = useT();
  const locale = useLocale();
  const entries = useLogEntries();
  const { local, online, goToStep } = useGameStore();
  const isReplay = table.mode === 'replay';
  const active = isReplay ? local!.step : entries.at(-1)?.seq;
  const activeRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Some browsers return a promise here, which React would mistake for a cleanup function.
    void activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div className="steam-log" data-testid="action-log" data-empty={entries.length === 0}>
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
    </div>
  );
}

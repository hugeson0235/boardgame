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
    <div className="p-3" data-testid="action-log">
      {online && <p className="mb-2 text-[13px] text-muted">{t('log.since')}</p>}
      {entries.length === 0 && <p className="text-muted">{t('log.empty')}</p>}
      <ol className="space-y-0.5 text-sm">
        {entries.map((entry) => {
          const player = table.state.players.find((p) => p.id === entry.playerId);
          const content = (
            <>
              <span className="w-7 shrink-0 text-right text-[13px] text-muted">{entry.seq}</span>
              <Medallion color={player?.color ?? ''} name={player?.displayName ?? '?'} characterId={player?.characterId} size={22} />
              <span className="min-w-0 text-left"><span className="font-semibold">{player?.displayName}</span> {logText(entry.event, locale)}</span>
            </>
          );
          const isActive = entry.seq === active;
          return (
            <li key={entry.seq} ref={isActive ? activeRow : undefined}>
              {isReplay ? (
                <button type="button" aria-current={isActive ? 'step' : undefined} className="flex w-full items-start gap-2 rounded px-1 py-1 hover:bg-raised aria-[current]:bg-raised" onClick={() => goToStep(entry.seq)}>{content}</button>
              ) : (
                <div className="flex items-start gap-2 px-1 py-1">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

import { incomeLevel, type BrassState } from '@boardgame/game-brass-birmingham';
import { WifiOff } from 'lucide-react';
import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { Medallion } from '../ui/PlayerChip';

export function TurnOrderTrack({ state, currentId, onInspectPlayer }: {
  state: BrassState; currentId: string | null; onInspectPlayer?(playerId: string): void;
}) {
  const t = useT();
  const locale = useLocale();
  const seats = useGameStore((s) => s.online?.room?.seats);
  return (
    <section className="turn-track flex min-w-0" aria-label={t('table.turnOrder')} data-testid="turn-order" data-players={state.turnOrder.length}>
      {state.turnOrder.map((id, index) => {
        const p = state.players.find((x) => x.id === id)!;
        const active = id === currentId;
        const offline = seats?.find((s) => s.playerId === id)?.connected === false;
        const stat = (label: string, value: string | number, key: string, title = label) => (
          <div className="flex items-baseline gap-0.5" title={title}>
            <dt className={key === 'money' ? 'hidden' : 'text-muted'}>{label}</dt>
            <dd className="font-semibold" data-testid={`${key}-${id}`}>{value}</dd>
          </div>
        );
        return (
          <article key={id} aria-current={active ? 'true' : undefined} data-testid={`turn-player-${id}`}
            data-fx-anchor={`player-${id}`} className="hud-glass turn-player pointer-events-auto relative flex shrink-0 items-center">
            <span className="relative flex shrink-0 pb-2" title={characterName(p.characterId, locale) ?? undefined}>
              <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={36} />
              <span className="barrel-seal display absolute bottom-0 left-1/2 flex size-[18px] -translate-x-1/2 items-center justify-center text-[11px] leading-none">{index + 1}</span>
            </span>
            <div className="min-w-0 flex-1">
              <header className="flex items-center gap-1">
                <span className="min-w-0 truncate font-semibold">{p.displayName}</span>
                {offline && <span role="img" aria-label={t('room.disconnected')} title={t('room.disconnected')}><WifiOff size={14} className="text-[#ffb59c]" /></span>}
              </header>
              <dl className="grid grid-cols-[auto_1fr] gap-x-1 whitespace-nowrap tabular-nums">
                {stat(t('table.money'), `£${p.money}`, 'money')}
                {stat(t('table.spentShort'), `£${p.spent}`, 'spent', t('table.spent'))}
                {stat(t('table.vp'), p.vp, 'vp')}
                {stat(t('table.income'), incomeLevel(p.incomeSpace), 'income')}
              </dl>
            </div>
            {onInspectPlayer && (
              <button type="button" className="absolute inset-0 rounded-xl" aria-haspopup="dialog"
                aria-label={`${p.displayName} · ${t('hand.openMat')}`} title={`${p.displayName} · ${t('hand.openMat')}`}
                onClick={() => onInspectPlayer(id)} />
            )}
          </article>
        );
      })}
    </section>
  );
}

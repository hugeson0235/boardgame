import { incomeLevel, type BrassState } from '@boardgame/game-brass-birmingham';
import { WifiOff } from 'lucide-react';
import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { RulebookTooltip } from '../game/RulebookTooltip';
import { Coins } from '../ui/Coins';
import { Medallion } from '../ui/PlayerChip';

/** Each player rides on a numbered beer barrel, first to act on top. */
export function TurnOrderTrack({ state, currentId, onInspectPlayer }: {
  state: BrassState; currentId: string | null; onInspectPlayer?(playerId: string): void;
}) {
  const t = useT();
  const locale = useLocale();
  const seats = useGameStore((s) => s.online?.room?.seats);
  return (
    <section className="turn-track pointer-events-none flex min-h-0 gap-1 lg:w-[13.5rem] lg:flex-col" aria-label={t('table.turnOrder')} data-testid="turn-order">
      <h2 className="hidden shrink-0 items-center justify-center gap-2 text-xs font-semibold lg:flex">
        {t('table.turnOrder')}<span className="pointer-events-auto"><RulebookTooltip rule="rule.order" /></span>
      </h2>
      {state.turnOrder.map((id, index) => {
        const p = state.players.find((x) => x.id === id)!;
        const active = id === currentId;
        const offline = seats?.find((s) => s.playerId === id)?.connected === false;
        const stat = (label: string, value: string | number, key: string, title = label) => (
          <div className="flex shrink-0 gap-1 whitespace-nowrap" title={title}>
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold" data-testid={`${key}-${id}`}>{value}</dd>
          </div>
        );
        return (
          <article key={id} aria-current={active ? 'true' : undefined} data-testid={`turn-player-${id}`}
            data-fx-anchor={`player-${id}`} className="oak-barrel pointer-events-auto relative flex w-[13.5rem] shrink-0 items-center gap-2 py-2 pr-3.5 pl-3">
            <span className="relative flex shrink-0 pb-2" title={characterName(p.characterId, locale) ?? undefined}>
              <span className="barrel-head flex"><Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={42} /></span>
              <span className="barrel-seal display absolute bottom-0 left-1/2 flex size-[19px] -translate-x-1/2 items-center justify-center text-[12px] leading-none">{index + 1}</span>
            </span>
            <div className="min-w-0 flex-1">
              <header className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate font-semibold">{p.displayName}</span>
                {offline && <span role="img" aria-label={t('room.disconnected')} title={t('room.disconnected')}><WifiOff size={15} className="text-[#ffb59c]" /></span>}
              </header>
              <dl className="text-xs leading-4">
                <div className="flex items-center gap-1.5">{stat(t('table.money'), `£${p.money}`, 'money')}<Coins amount={p.money} size={12} /></div>
                <div className="flex items-center gap-1.5">{stat(t('table.spentShort'), `£${p.spent}`, 'spent', t('table.spent'))}<Coins amount={p.spent} size={12} /></div>
                <div className="flex gap-3">{stat(t('table.vp'), p.vp, 'vp')}{stat(t('table.income'), incomeLevel(p.incomeSpace), 'income')}</div>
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

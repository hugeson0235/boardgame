import { incomeLevel, type BrassState } from '@boardgame/game-brass-birmingham';
import { WifiOff } from 'lucide-react';
import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { RulebookTooltip } from '../game/RulebookTooltip';
import { Medallion } from '../ui/PlayerChip';

export function TurnOrderTrack({ state, currentId }: { state: BrassState; currentId: string | null }) {
  const t = useT();
  const locale = useLocale();
  const seats = useGameStore((s) => s.online?.room?.seats);
  return (
    <section className="flex shrink-0 gap-2 overflow-x-auto border-line bg-surface p-2 lg:w-44 lg:flex-col lg:overflow-y-auto lg:border-r" aria-label={t('table.turnOrder')} data-testid="turn-order">
      <h2 className="hidden items-center justify-between px-1 text-[13px] text-muted lg:flex">{t('table.turnOrder')}<RulebookTooltip rule="rule.order" /></h2>
      {state.turnOrder.map((id) => {
        const p = state.players.find((x) => x.id === id)!;
        const active = id === currentId;
        const offline = seats?.find((s) => s.playerId === id)?.connected === false;
        const stats: [string, string | number, string][] = [
          [t('table.money'), `£${p.money}`, 'money'],
          [t('table.vp'), p.vp, 'vp'],
          [t('table.income'), incomeLevel(p.incomeSpace), 'income'],
          [t('table.spent'), `£${p.spent}`, 'spent'],
        ];
        return (
          <article key={id} aria-current={active ? 'true' : undefined} data-testid={`turn-player-${id}`} className={`min-w-40 rounded border p-2 lg:min-w-0 ${active ? 'border-accent bg-raised ring-1 ring-accent' : 'border-line'}`}>
            <header className="mb-1 flex items-center gap-2" title={characterName(p.characterId, locale) ?? undefined}>
              <Medallion color={p.color} name={p.displayName} size={28} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.displayName}</span>
              {offline && <span role="img" aria-label={t('room.disconnected')} title={t('room.disconnected')}><WifiOff size={15} className="text-danger-text" /></span>}
            </header>
            <dl className="flex flex-wrap gap-x-3 text-[13px]">
              {stats.map(([label, value, key]) => (
                <div key={key} className={`flex justify-between gap-1 ${key === 'income' || key === 'spent' ? 'w-full' : 'flex-1 whitespace-nowrap'}`}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="whitespace-nowrap font-semibold" data-testid={`${key}-${id}`}>{value}</dd>
                </div>
              ))}
            </dl>
          </article>
        );
      })}
    </section>
  );
}

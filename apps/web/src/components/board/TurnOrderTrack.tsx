import { incomeLevel, type BrassState } from '@boardgame/game-brass-birmingham';
import { WifiOff } from 'lucide-react';
import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { RulebookTooltip } from '../game/RulebookTooltip';
import { Coins } from '../ui/Coins';
import { Medallion } from '../ui/PlayerChip';

/** The numbered beer barrel printed at each place in the turn order. */
function OrderBarrel({ place, lit }: { place: number; lit: boolean }) {
  return (
    <svg viewBox="0 0 34 26" width="34" height="26" aria-hidden className="relative -mt-2.5">
      <path d="M4 1.5h26q5 11.5 0 23H4q-5-11.5 0-23z" fill="#8a5a2b" stroke="#2b1a08" strokeWidth="1.4" />
      <path d="M10.5 1.5q-2.6 11.5 0 23M23.5 1.5q2.6 11.5 0 23" fill="none" stroke="#5a3715" strokeWidth="1.1" />
      <path d="M5.6 1.5q-4 11.5 0 23M28.4 1.5q4 11.5 0 23" fill="none" stroke={lit ? '#f0d595' : '#b08a4a'} strokeWidth="2.2" />
      <circle cx="17" cy="13" r="8.6" fill="#1b130c" stroke={lit ? '#f0d595' : '#b08a4a'} strokeWidth="1.2" />
      <text x="17" y="17.6" textAnchor="middle" fontSize="13" fontWeight="700" fill="#f8ecd0" fontFamily="var(--font-display)">{place}</text>
    </svg>
  );
}

export function TurnOrderTrack({ state, currentId }: { state: BrassState; currentId: string | null }) {
  const t = useT();
  const locale = useLocale();
  const seats = useGameStore((s) => s.online?.room?.seats);
  return (
    <section className="flex shrink-0 gap-2 overflow-x-auto p-2 lg:w-[13.5rem] lg:flex-col lg:overflow-y-auto" aria-label={t('table.turnOrder')} data-testid="turn-order">
      <h2 className="plaque hidden shrink-0 items-center justify-between px-2 text-[13px] text-muted lg:flex">{t('table.turnOrder')}<RulebookTooltip rule="rule.order" /></h2>
      {state.turnOrder.map((id, index) => {
        const p = state.players.find((x) => x.id === id)!;
        const active = id === currentId;
        const offline = seats?.find((s) => s.playerId === id)?.connected === false;
        const stat = (label: string, value: string | number, key: string, title = label) => (
          <div className="flex gap-1 whitespace-nowrap" title={title}>
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold" data-testid={`${key}-${id}`}>{value}</dd>
          </div>
        );
        return (
          <article key={id} aria-current={active ? 'true' : undefined} data-testid={`turn-player-${id}`} className="plaque flex min-w-[12.5rem] shrink-0 gap-2 p-2 lg:min-w-0">
            <span className="flex w-12 shrink-0 flex-col items-center" title={characterName(p.characterId, locale) ?? undefined}>
              <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={48} />
              <OrderBarrel place={index + 1} lit={active} />
            </span>
            <div className="min-w-0 flex-1">
              <header className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate font-semibold">{p.displayName}</span>
                {offline && <span role="img" aria-label={t('room.disconnected')} title={t('room.disconnected')}><WifiOff size={15} className="text-danger-text" /></span>}
              </header>
              <dl className="text-[12.5px] leading-[1.15rem]">
                <div className="flex items-center gap-1.5 overflow-hidden">{stat(t('table.money'), `£${p.money}`, 'money')}<Coins amount={p.money} /></div>
                <div className="flex items-center gap-1.5 overflow-hidden">{stat(t('table.spentShort'), `£${p.spent}`, 'spent', t('table.spent'))}<Coins amount={p.spent} /></div>
                <div className="flex gap-2">{stat(t('table.vp'), p.vp, 'vp')}{stat(t('table.income'), incomeLevel(p.incomeSpace), 'income')}</div>
              </dl>
            </div>
          </article>
        );
      })}
    </section>
  );
}

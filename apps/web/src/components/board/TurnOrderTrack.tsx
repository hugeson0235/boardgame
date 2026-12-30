import type { CSSProperties, ReactNode } from 'react';
import { INCOME_TRACK, LINK_LIMIT, incomeLevel, type BrassState } from '@boardgame/game-brass-birmingham';
import { WifiOff } from 'lucide-react';
import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { Medallion } from '../ui/PlayerChip';
import { IncomeArrow, VpHex } from './RightIndustryDock';
import { hoverTarget, type OnHover } from './SteamHoverCard';
import '../../styles/steam-hud.css';

export function CoinIcon({ plus = false }: { plus?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="11" fill="#d5a546" stroke="#2f1c08" strokeWidth="1" />
      <circle cx="12" cy="12" r="8.4" fill="none" stroke="#8f6420" strokeWidth="1.1" />
      <path d="M4 9.5A8.6 8.6 0 0 1 14 3.4" fill="none" stroke="#fff1bd" strokeWidth="1.4" strokeLinecap="round" />
      {plus
        ? <path d="M12 7v10M7 12h10" stroke="#3a230c" strokeWidth="2.4" strokeLinecap="round" />
        : <path d="M15.6 8.6c-.5-1.5-1.6-2.2-3-2.2-1.8 0-2.9 1.2-2.9 2.9 0 1.7 1 2.9 1 4.6 0 1.6-.9 2.6-2.2 3.3h7.6M8.4 12.3h5.2" fill="none" stroke="#3a230c" strokeWidth="1.9" strokeLinecap="round" />}
    </svg>
  );
}

/** Where every player stands, in turn order down the left edge. A plaque opens its owner's mat. */
export function TurnOrderTrack({ state, currentId, onInspectPlayer, onHover }: {
  state: BrassState; currentId: string | null; onInspectPlayer?(playerId: string): void; onHover?: OnHover;
}) {
  const t = useT();
  const locale = useLocale();
  const seats = useGameStore((s) => s.online?.room?.seats);
  const turns = state.turnOrder.length;
  const first = Math.max(0, state.turnOrder.indexOf(currentId ?? ''));
  return (
    <section className="steam-plaques steam-iron" aria-label={t('table.turnOrder')} data-testid="turn-order" data-players={state.turnOrder.length}>
      {state.turnOrder.map((id, i) => {
        const p = state.players.find((x) => x.id === id)!;
        const active = id === currentId;
        const offline = seats?.find((s) => s.playerId === id)?.connected === false;
        const level = incomeLevel(p.incomeSpace);
        const tooltip = (text: string | undefined) => (onHover ? undefined : text);
        const describe = () => ({
          title: p.displayName,
          subtitle: characterName(p.characterId, locale) ?? undefined,
          lines: [
            `${t('table.vp')}: ${p.vp}`,
            `${t('table.money')}: £${p.money}`,
            `${t('table.income')}: ${level > 0 ? `+${level}` : level}`,
            t('table.linksLeft', { n: LINK_LIMIT - state.links.filter((link) => link.ownerId === id).length }),
          ],
        });
        const stat = (label: string, icon: ReactNode, value: string | number, testId?: string, className?: string) => (
          <div title={tooltip(label)}>
            <dt><span role="img" aria-label={label}>{icon}</span></dt>
            <dd data-testid={testId} className={className}>{value}</dd>
          </div>
        );
        return (
          <article key={id} aria-current={active ? 'true' : undefined} data-testid={`turn-player-${id}`}
            data-fx-anchor={`player-${id}`} className="steam-plaque"
            // On a phone whoever is to act comes first, and the rest follow in the order they will play.
            style={{ '--seat': (i - first + turns) % turns } as CSSProperties}
            {...hoverTarget(onHover, describe)}>
            <header className="steam-plaque-name">
              <span className="min-w-0 truncate">{p.displayName}</span>
              {offline && <span role="img" aria-label={t('room.disconnected')} title={t('room.disconnected')}><WifiOff size={14} className="text-[#ffb59c]" /></span>}
            </header>
            <div className="steam-frame steam-plaque-body">
              <span className="steam-portrait" title={tooltip(characterName(p.characterId, locale) ?? undefined)}>
                <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={active ? 64 : 58} />
              </span>
              <dl className="steam-stats">
                {stat(t('table.vp'), <VpHex />, p.vp, `vp-${id}`)}
                {stat(t('table.money'), <CoinIcon />, p.money, `money-${id}`)}
                {stat(t('table.incomeLevel'), <CoinIcon plus />, level > 0 ? `+${level}` : level, `income-${id}`, 'income')}
                {stat(t('table.incomeSpace'), <IncomeArrow />, `${p.incomeSpace}/${INCOME_TRACK.lastIndexOf(level)}`)}
              </dl>
            </div>
            <p className="steam-spent">
              <span className="sr-only">{t('table.spent')}</span>
              <span className="steam-coin" data-testid={`spent-${id}`}>{p.spent}</span>
            </p>
            {onInspectPlayer && (
              <button type="button" aria-haspopup="dialog" aria-label={`${p.displayName} · ${t('hand.openMat')}`}
                title={tooltip(`${p.displayName} · ${t('table.spent')} £${p.spent} · ${t('hand.openMat')}`)} onClick={() => onInspectPlayer(id)} />
            )}
          </article>
        );
      })}
    </section>
  );
}

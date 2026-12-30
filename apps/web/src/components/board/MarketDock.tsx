import { useEffect, useRef, useState } from 'react';
import { COAL_MARKET, IRON_MARKET, buyPrice } from '@boardgame/game-brass-birmingham';
import { useLocale, useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
import { Cube } from './icons';
import { hoverTarget, hoverText, type OnHover } from './SteamHoverCard';
import '../../styles/steam-hud.css';

const MARKETS = { coal: COAL_MARKET, iron: IRON_MARKET };
type Mineral = keyof typeof MARKETS;

/** Two sockets per price, filled from the dearest down. The capital is the price once it is empty. */
function Column({ kind, count, onHover }: { kind: Mineral; count: number; onHover?: OnHover }) {
  const t = useT();
  const locale = useLocale();
  const market = MARKETS[kind];
  const buy = buyPrice(market, count);
  const name = t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket');
  const first = market.prices.length - count;
  const rows = [...new Set(market.prices)].map((price, row) => ({ price, slots: [row * 2 + 1, row * 2] })).reverse();
  return (
    <div className="steam-column" role="group" aria-label={`${name}: ${t('res.left', { n: count })}, ${t('board.buy', { n: buy })}`}
      title={onHover ? undefined : name} data-testid={`${kind}-market`} data-count={count} data-resource={kind} data-fx-anchor={`market-${kind}`}
      {...hoverTarget(onHover, () => ({ title: name, lines: [hoverText('price', locale, buy), t('res.left', { n: count })] }))}>
      <span className="steam-quote" aria-hidden><Cube kind={kind} size={18} />{count}</span>
      <div className="steam-ladder" aria-hidden>
        <span className="cap" aria-current={buy === market.fallback ? 'true' : undefined}><span className="steam-coin">{market.fallback}</span></span>
        <ol className="steam-frame">
          {rows.map(({ price, slots }) => (
            <li key={price} aria-current={price === buy ? 'true' : undefined}>
              {/* Both columns stand on the same floor, so one scale serves them. */}
              {kind === 'coal' && <span className="steam-coin">{price}</span>}
              {slots.map((slot) => (
                <span key={slot} className="steam-socket" data-filled={slot >= first}>{slot >= first && <Cube kind={kind} />}</span>
              ))}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** The two towers. On a small screen they fold into a pill of stock counts, and a tap on it stands them up. */
export function MarketDock({ coal, iron, drawerOpen, onHover }: { coal: number; iron: number; drawerOpen: boolean; onHover?: OnHover }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const shelf = useRef<HTMLElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  // Unfolded, it lies over the map. The next press anywhere else only puts it away, and an action does so by itself.
  useEffect(() => {
    if (!expanded) return;
    const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
    const press = (event: PointerEvent) => {
      if (shelf.current?.contains(event.target as Node)) return;
      swallow(event);
      setExpanded(false);
      fold.current?.focus({ preventScroll: true });
      // The press must not reach the slot underneath as a click either.
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.addEventListener('pointerup', () => window.setTimeout(() => window.removeEventListener('click', swallow, true)), { once: true });
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      swallow(event);
      setExpanded(false);
      fold.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', keydown, true);
    const unsubscribe = useDraftStore.subscribe(({ kind, cardId, draggingCardId }) => {
      if (kind || cardId || draggingCardId) setExpanded(false);
    });
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', keydown, true);
      unsubscribe();
    };
  }, [expanded]);
  return (
    <aside ref={shelf} className="steam-iron steam-market-tower" data-drawer={drawerOpen} data-expanded={expanded} aria-label={t('market.title')}>
      <div className="steam-columns">
        <Column kind="coal" count={coal} onHover={onHover} />
        <Column kind="iron" count={iron} onHover={onHover} />
      </div>
      <button ref={fold} type="button" data-testid="btn-market-expand" aria-expanded={expanded} className="steam-market-fold"
        aria-label={t(expanded ? 'market.collapse' : 'market.expand')} onClick={() => setExpanded(!expanded)} />
    </aside>
  );
}

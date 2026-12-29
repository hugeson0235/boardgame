import { useState } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import { COAL_MARKET, IRON_MARKET, buyPrice, sellPrice } from '@boardgame/game-brass-birmingham';
import { useLocale, useT } from '../../i18n';
import { Cube } from './icons';

const MARKETS = { coal: COAL_MARKET, iron: IRON_MARKET };
type Mineral = keyof typeof MARKETS;
interface Stock { kind: Mineral; count: number }

function Quote({ kind, count }: Stock) {
  const t = useT();
  const market = MARKETS[kind];
  const buy = t('board.buy', { n: buyPrice(market, count) });
  const sell = sellPrice(market, count);
  const name = t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket');
  return (
    <span className="market-quote" role="group" aria-label={name} data-testid={`${kind}-market`}
      data-count={count} data-resource={kind} data-fx-anchor={`market-${kind}`}>
      <span className="market-name"><Cube kind={kind} size={19} />{t(`res.${kind}`)}</span>
      <strong className="text-accent-text">{buy}</strong>
      <span className="market-sell">{sell ? t('board.sell', { n: sell }) : t('board.full')}</span>
      <span className="market-stock" title={t('res.left', { n: count })}>
        <span className="market-rack" aria-hidden>
          {market.prices.map((_, i) => <i key={i} data-filled={i < count} />)}
        </span>
        <span>{count}</span>
      </span>
    </span>
  );
}

/** Each tier has two slots, filled from the expensive end. The final price is unlimited. */
function PriceLadder({ kind, count }: Stock) {
  const t = useT();
  const market = MARKETS[kind];
  const buy = buyPrice(market, count);
  const first = market.prices.length - count;
  return (
    <section>
      <h3 className="display text-center text-xs text-accent-text">{t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket')}</h3>
      <ol>
        {[...new Set(market.prices), market.fallback].map((price, row) => (
          <li key={price} aria-current={price === buy ? 'true' : undefined}>
            <span>£{price}</span>
            {price === market.fallback ? <span className="col-span-2 text-center text-lg">∞</span>
              : [0, 1].map((col) => (
                <span key={col} className="market-socket">
                  {row * 2 + col >= first && <Cube kind={kind} size={16} />}
                </span>
              ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function MarketDock({ coal, iron, drawerOpen }: { coal: number; iron: number; drawerOpen: boolean }) {
  const locale = useLocale();
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const expanded = pinned || hover;
  const label = locale === 'ko' ? '시장 가격표' : 'Market prices';
  return (
    <aside className="market-dock pointer-events-auto absolute z-20" data-drawer={drawerOpen} aria-label={label}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse' && window.matchMedia('(hover: hover) and (min-width: 64rem)').matches) setHover(true); }}
      onPointerLeave={() => setHover(false)}>
      <button type="button" data-testid="btn-market-expand" aria-expanded={expanded} aria-controls="market-prices"
        className="hud-glass market-toggle" title={label}
        onBlur={() => setPinned(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && expanded) {
            e.preventDefault();
            setHover(false);
            setPinned(false);
          }
        }}
        onClick={() => { setHover(false); setPinned(!pinned); }}>
        <Quote kind="coal" count={coal} />
        <Quote kind="iron" count={iron} />
        <span className="market-handle">
          <ChevronLeft size={15} className="hidden lg:block" aria-hidden />
          <ChevronDown size={15} className="lg:hidden" aria-hidden />
          <span className="hidden lg:inline">{locale === 'ko' ? '가격표' : 'Prices'}</span>
        </span>
      </button>
      <div id="market-prices" className="market-ladders" data-testid="market-prices" aria-hidden={!expanded}>
        <div className="hud-glass grid grid-cols-2 gap-2 rounded-xl p-2.5">
          <PriceLadder kind="coal" count={coal} />
          <PriceLadder kind="iron" count={iron} />
        </div>
      </div>
    </aside>
  );
}

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { COAL_MARKET, IRON_MARKET, buyPrice, sellPrice } from '@boardgame/game-brass-birmingham';
import { useLocale, useT } from '../../i18n';
import { Cube } from './icons';
import '../../styles/steam-hud.css';

const MARKETS = { coal: COAL_MARKET, iron: IRON_MARKET };
type Mineral = keyof typeof MARKETS;
interface Stock { kind: Mineral; count: number }

/** Two sockets per price, filled from the dearest down. The capital is the price once it is empty. */
function Column({ kind, count }: Stock) {
  const t = useT();
  const market = MARKETS[kind];
  const buy = buyPrice(market, count);
  const name = t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket');
  const first = market.prices.length - count;
  const rows = [...new Set(market.prices)].map((price, row) => ({ price, slots: [row * 2 + 1, row * 2] })).reverse();
  return (
    <div className="steam-column" role="group" aria-label={`${name}: ${t('res.left', { n: count })}, ${t('board.buy', { n: buy })}`}
      title={name} data-testid={`${kind}-market`} data-count={count} data-resource={kind} data-fx-anchor={`market-${kind}`}>
      <span className="steam-quote" aria-hidden><Cube kind={kind} size={18} />{count}<strong>{t('board.buy', { n: buy })}</strong></span>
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

function Prices({ kind, count }: Stock) {
  const t = useT();
  const locale = useLocale();
  const market = MARKETS[kind];
  const sell = sellPrice(market, count);
  const next = [2, 3].map((n) => ({
    n, total: Array.from({ length: n }, (_, i) => buyPrice(market, Math.max(0, count - i))).reduce((a, b) => a + b, 0),
  }));
  return (
    <section>
      <h3><Cube kind={kind} size={17} />{t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket')}</h3>
      <dl>
        <dt className="text-accent-text">{t('board.buy', { n: buyPrice(market, count) })}</dt>
        <dd>{sell ? t('board.sell', { n: sell }) : t('board.full')}</dd>
        {next.map(({ n, total }) => (
          <div key={n} className="contents">
            <dt className="text-muted">{locale === 'ko' ? `${n}개 구매` : `Buy ${n} units`}</dt><dd>£{total}</dd>
          </div>
        ))}
        <dt className="text-muted">{locale === 'ko' ? '재고' : 'In stock'}</dt><dd>{count}/{market.prices.length}</dd>
      </dl>
    </section>
  );
}

export function MarketDock({ coal, iron, drawerOpen }: { coal: number; iron: number; drawerOpen: boolean }) {
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const label = locale === 'ko' ? '시장 가격표' : 'Market prices';
  return (
    <aside className="steam-iron steam-market-tower" data-drawer={drawerOpen} data-expanded={expanded} aria-label={label}>
      <div className="steam-columns">
        <Column kind="coal" count={coal} />
        <Column kind="iron" count={iron} />
      </div>
      <button type="button" data-testid="btn-market-expand" aria-expanded={expanded} aria-controls="market-prices"
        className="steam-frame steam-market-button" title={label}
        onBlur={() => setExpanded(false)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !expanded) return;
          e.preventDefault();
          setExpanded(false);
        }}
        onClick={() => setExpanded(!expanded)}>
        <span>{label}</span>{expanded ? <ChevronDown size={13} aria-hidden /> : <ChevronUp size={13} aria-hidden />}
      </button>
      <div id="market-prices" className="steam-frame steam-prices" data-testid="market-prices" aria-hidden={!expanded}>
        <Prices kind="coal" count={coal} />
        <Prices kind="iron" count={iron} />
      </div>
    </aside>
  );
}

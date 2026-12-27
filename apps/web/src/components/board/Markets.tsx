import { COAL_MARKET, IRON_MARKET, buyPrice, sellPrice, type Market } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import { Cube } from './icons';

const X = 1088;
const WIDTH = 176;
const ROW = 32;

function MarketPanel({ kind, market, count, y }: { kind: 'coal' | 'iron'; market: Market; count: number; y: number }) {
  const t = useT();
  const prices = [...new Set(market.prices)];
  const firstCube = market.prices.length - count;
  const buy = buyPrice(market, count);
  const sell = sellPrice(market, count);
  const name = t(kind === 'coal' ? 'board.coalMarket' : 'board.ironMarket');
  const height = 74 + (prices.length + 1) * ROW;
  return (
    <g transform={`translate(${X} ${y})`} data-testid={`${kind}-market`} data-count={count} role="group" aria-label={`${name}: ${count}, ${t('board.buy', { n: buy })}`}>
      <rect width={WIDTH} height={height} rx="6" fill="var(--plate)" stroke="var(--brass)" strokeWidth="1.5" />
      <text x="14" y="27" fontSize="17" fontWeight="700" fill="var(--ink)" fontFamily="var(--font-display)">{name}</text>
      <text x="14" y="50" fontSize="14" fontWeight="600" fill="var(--accent-text)">{t('board.buy', { n: buy })}</text>
      <text x={WIDTH - 14} y="50" fontSize="14" textAnchor="end" fill="var(--muted)">
        {sell ? t('board.sell', { n: sell }) : t('board.full')}
      </text>
      {prices.map((price, row) => (
        <g key={price} transform={`translate(0 ${62 + row * ROW})`}>
          {price === buy && count > 0 && <rect x="6" y="1" width={WIDTH - 12} height={ROW - 2} rx="4" fill="var(--accent)" opacity="0.18" />}
          <text x="16" y="22" fontSize="16" fontWeight="600" fill="var(--ink)">£{price}</text>
          {[0, 1].map((column) => {
            const filled = row * 2 + column >= firstCube;
            return (
              <g key={column} transform={`translate(${72 + column * 46} 3)`}>
                <rect width="26" height="26" rx="3" fill={filled ? 'var(--slot)' : 'var(--bg)'} stroke="var(--line)" strokeDasharray={filled ? undefined : '3 2'} opacity={filled ? 1 : 0.65} />
                {filled && <g className="token"><Cube kind={kind} x={2} y={2} size={22} /></g>}
              </g>
            );
          })}
        </g>
      ))}
      <g transform={`translate(0 ${62 + prices.length * ROW})`}>
        {count === 0 && <rect x="6" y="1" width={WIDTH - 12} height={ROW - 2} rx="4" fill="var(--accent)" opacity="0.18" />}
        <text x="16" y="22" fontSize="16" fontWeight="600" fill="var(--ink)">£{market.fallback}</text>
        <text x="88" y="24" fontSize="22" fill="var(--muted)">∞</text>
      </g>
    </g>
  );
}

export function Markets({ coal, iron }: { coal: number; iron: number }) {
  return (
    <>
      <MarketPanel kind="coal" market={COAL_MARKET} count={coal} y={20} />
      <MarketPanel kind="iron" market={IRON_MARKET} count={iron} y={366} />
    </>
  );
}

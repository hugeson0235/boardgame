const COINS = [
  { value: 15, face: '#e2b13c', edge: '#7d5510' },
  { value: 5, face: '#c9ced4', edge: '#5d646c' },
  { value: 1, face: '#b8703a', edge: '#5c2f10' },
];
const MOST_SHOWN = 9;

/** The amount as a row of overlapping clay coins, largest first. The figure is always printed beside it. */
export function Coins({ amount, size = 14 }: { amount: number; size?: number }) {
  let rest = Math.max(0, amount);
  const coins = COINS.flatMap((coin) => {
    const count = Math.floor(rest / coin.value);
    rest -= count * coin.value;
    return Array.from({ length: count }, () => coin);
  }).slice(0, MOST_SHOWN);
  if (!coins.length) return null;
  const step = size * 0.45;
  const summary = COINS.map(({ value }) => ({ value, n: coins.filter((c) => c.value === value).length }))
    .filter(({ n }) => n).map(({ value, n }) => `£${value}×${n}`).join(' + ');
  const width = size + (coins.length - 1) * step;
  return (
    <svg aria-hidden width={width} height={size + 1} viewBox={`0 0 ${width} ${size + 1}`} className="shrink-0">
      <title>{summary}</title>
      {coins.map((coin, i) => (
        <g key={i} transform={`translate(${i * step + size / 2} ${size / 2})`}>
          <circle r={size / 2 - 0.6} cy="1" fill={coin.edge} />
          <circle r={size / 2 - 0.6} fill={coin.face} stroke={coin.edge} strokeWidth="0.9" />
          <circle r={size / 2 - 3} fill="none" stroke={coin.edge} strokeWidth="0.8" strokeDasharray="1.6 1.2" />
        </g>
      ))}
    </svg>
  );
}

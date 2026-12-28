import { memo } from 'react';
import { BUILD_LOCATIONS, ROUNDS_PER_ERA, type BrassState, type LocationId, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import { useUiStore } from '../../store/uiStore';
import { BOARD_HEIGHT, BOARD_WIDTH, BOXES } from './geometry';

/** Furnace towns that light the sky around them on the Night board. */
const HUBS: LocationId[] = ['birmingham', 'wolverhampton', 'coalbrookdale', 'stoke-on-trent', 'derby'];
/**
 * The paintings carry their own printed border, which would run through the outer cities. They are
 * drawn this much larger, so that border falls outside the board and the brass frame replaces it.
 */
const BLEED = 1.1;

/** Repeatable scatter, so a town looks the same on every visit. */
const seeded = (n: number) => {
  const x = Math.sin(n * 78.233 + 4.1) * 43758.5453;
  return x - Math.floor(x);
};
const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Houses huddled around each town's sockets, gathered into one path per material. */
const TOWNS = (() => {
  let walls = '';
  let sides = '';
  let roofs = '';
  let windows = '';
  let stacks = '';
  BUILD_LOCATIONS.forEach(({ id, slots }, town) => {
    const box = BOXES[id];
    const count = slots.length === 1 ? 7 : 8 + slots.length * 2;
    const houses = Array.from({ length: count }, (_, i) => {
      const seed = town * 97 + i * 5;
      const angle = ((i + seeded(seed) * 1.6) / count) * Math.PI * 2;
      const reach = 2 + seeded(seed + 1) ** 2 * 24;
      return {
        x: box.cx + Math.cos(angle) * (box.width / 2 + reach) - 6,
        y: box.cy + Math.sin(angle) * (box.height / 2 + reach) + 5,
        seed,
      };
    }).sort((a, b) => a.y - b.y);
    for (const { x, y, seed } of houses) {
      const w = 5 + seeded(seed + 2) * 4;
      const h = 5 + seeded(seed + 3) * 6;
      const peak = w * 0.55;
      const d = 5 + seeded(seed + 4) * 7;
      const rise = d * 0.42;
      walls += `M${at(x, y)}v${-h}l${at(w / 2, -peak)}l${at(w / 2, peak)}v${h}z`;
      sides += `M${at(x + w, y)}v${-h}l${at(d, -rise)}v${h}z`;
      roofs += `M${at(x + w, y - h)}l${at(-w / 2, -peak)}l${at(d, -rise)}l${at(w / 2, peak)}z`;
      if (seeded(seed + 5) > 0.35) windows += `M${at(x + w * 0.3, y - h * 0.75)}h1.7v2.4h-1.7z`;
      if (seeded(seed + 6) > 0.3) windows += `M${at(x + w + d * 0.3, y - h * 0.72 - rise * 0.3)}l1.7-.7v2.4l-1.7 .7z`;
      if (seeded(seed + 7) > 0.5) windows += `M${at(x + w + d * 0.65, y - h * 0.72 - rise * 0.65)}l1.7-.7v2.4l-1.7 .7z`;
      if (seeded(seed + 8) > 0.72) stacks += `M${at(x + w / 2 + d * 0.6, y - h - peak - rise * 0.4)}v-9h2.6v9z`;
    }
  });
  return { walls, sides, roofs, windows, stacks };
})();

function Towns({ day }: { day: boolean }) {
  const line = day ? { stroke: '#6b4a22', strokeWidth: 0.7 } : { stroke: '#0a0c0f', strokeWidth: 0.6 };
  return (
    <>
      {BUILD_LOCATIONS.map(({ id }) => {
        const { cx, cy, width, height } = BOXES[id];
        return <ellipse key={id} cx={cx} cy={cy} rx={width / 2 + 62} ry={height / 2 + 54} fill={day ? 'url(#sepia)' : 'url(#townlight)'} />;
      })}
      <g opacity={day ? 0.55 : 0.6} strokeLinejoin="round" {...line}>
        <path d={TOWNS.stacks} fill={day ? '#b98a5c' : '#4a3029'} />
        <path d={TOWNS.sides} fill={day ? '#d9c295' : '#1b1f25'} />
        <path d={TOWNS.walls} fill={day ? '#f1e3c0' : '#2a2a2d'} />
        <path d={TOWNS.roofs} fill={day ? '#bb9668' : '#39404a'} />
      </g>
      <path d={TOWNS.windows} fill={day ? '#7a5526' : '#ffc45e'} opacity={day ? 0.6 : 0.95} />
    </>
  );
}

function Corner({ x, y, sx, sy }: { x: number; y: number; sx: number; sy: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${sx} ${sy})`} fill="none" stroke="var(--brass)" strokeWidth="1.6" strokeLinecap="round">
      <path d="M0 54V6q0-6 6-6h48" stroke="var(--brass-hi)" strokeWidth="3" />
      <path d="M9 40V18q0-9 9-9h22" />
      <path d="M9 40q0 7 5 7t5-5-5-4M40 9q7 0 7 5t-5 5-4-5" />
      <path d="M14 14q12 0 12 12M14 14q0 0 9 9" />
      <circle cx="6" cy="6" r="2.6" fill="var(--brass-hi)" stroke="var(--brass-lo)" strokeWidth="1" />
    </g>
  );
}

/** The painted map inside an engraved brass frame. */
export const Terrain = memo(function Terrain() {
  const theme = useUiStore((s) => s.theme);
  const width = BOARD_WIDTH * BLEED;
  const height = BOARD_HEIGHT * BLEED;
  return (
    <g aria-hidden>
      <defs>
        <clipPath id="frame"><rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="10" /></clipPath>
        <radialGradient id="gaslight">
          <stop offset="0" stopColor="#ffb347" stopOpacity="0.34" />
          <stop offset="0.45" stopColor="#ff9a3c" stopOpacity="0.13" />
          <stop offset="1" stopColor="#ff9a3c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="townlight">
          <stop offset="0.35" stopColor="#ffb64f" stopOpacity="0.4" />
          <stop offset="0.7" stopColor="#f0912e" stopOpacity="0.13" />
          <stop offset="1" stopColor="#f0912e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sepia">
          <stop offset="0.35" stopColor="#8a5a22" stopOpacity="0.3" />
          <stop offset="1" stopColor="#8a5a22" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lantern">
          <stop offset="0" stopColor="#ffe3a0" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffb52e" stopOpacity="0.25" />
        </radialGradient>
        <radialGradient id="vignette" cx="0.5" cy="0.48" r="0.72">
          <stop offset="0.62" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor={theme === 'day' ? '#5a3a10' : '#000'} stopOpacity={theme === 'day' ? 0.2 : 0.5} />
        </radialGradient>
        <pattern id="brick" width="24" height="12" patternUnits="userSpaceOnUse">
          <rect width="24" height="12" fill="#3a1d13" />
          <path d="M.7.7h22.6v4.6H.7zM-11.3 6.7h22.6v4.6h-22.6zM12.7 6.7h22.6v4.6H12.7z" fill="#73402a" />
        </pattern>
      </defs>
      {/* Board thickness, resting on the table. */}
      <rect x="-4" y="2" width={BOARD_WIDTH + 8} height={BOARD_HEIGHT + 10} rx="13" fill="#000" opacity="0.35" />
      <rect x="-2" y="0" width={BOARD_WIDTH + 4} height={BOARD_HEIGHT + 6} rx="12" fill="var(--brass-lo)" />
      <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="10" fill="var(--land)" />
      <g clipPath="url(#frame)">
        <image
          href={theme === 'day' ? '/assets/board-day.webp' : '/assets/board-night.webp'}
          x={(BOARD_WIDTH - width) / 2} y={(BOARD_HEIGHT - height) / 2} width={width} height={height}
          preserveAspectRatio="xMidYMid slice"
        />
        <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="var(--scrim)" />
        {theme === 'night' && HUBS.map((id) => (
          <circle key={id} cx={BOXES[id].cx} cy={BOXES[id].cy} r="185" fill="url(#gaslight)" />
        ))}
        <Towns day={theme === 'day'} />
        <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="url(#vignette)" />
      </g>
      <rect x="6" y="6" width={BOARD_WIDTH - 12} height={BOARD_HEIGHT - 12} rx="7" fill="none" stroke="var(--brass)" strokeWidth="2.6" />
      <rect x="11.5" y="11.5" width={BOARD_WIDTH - 23} height={BOARD_HEIGHT - 23} rx="4" fill="none" stroke="var(--brass)" strokeWidth="1" opacity="0.8" />
      <Corner x={6} y={6} sx={1} sy={1} />
      <Corner x={BOARD_WIDTH - 6} y={6} sx={-1} sy={1} />
      <Corner x={6} y={BOARD_HEIGHT - 6} sx={1} sy={-1} />
      <Corner x={BOARD_WIDTH - 6} y={BOARD_HEIGHT - 6} sx={-1} sy={-1} />
    </g>
  );
});

const TICKS = Array.from({ length: 32 }, (_, i) => i * 11.25);

export function Cartouche({ state }: { state: BrassState }) {
  const t = useT();
  const rounds = ROUNDS_PER_ERA[state.players.length as PlayerCount];
  return (
    <g transform="translate(24 146)" textAnchor="middle" data-testid="board-era" data-era={state.era}>
      <g transform="translate(66 50)" aria-hidden>
        <circle r="44" fill="var(--plate)" stroke="var(--brass)" strokeWidth="2.2" />
        <circle r="38" fill="none" stroke="var(--brass)" strokeWidth="0.9" />
        {TICKS.map((angle) => <path key={angle} d="M0-43v5" transform={`rotate(${angle})`} stroke="var(--brass)" strokeWidth={angle % 45 ? 0.8 : 1.8} />)}
        <g transform="rotate(45)" fill="var(--brass)" opacity="0.55"><path d="M0-27 4-4 27 0 4 4 0 27-4 4-27 0-4-4z" /></g>
        <path d="M0-37 6-6 37 0 6 6 0 37-6 6-37 0-6-6z" fill="var(--brass-lo)" />
        <path d="M0-37V0L-6-6zM37 0H0L6-6zM0 37V0L6 6zM-37 0H0L-6 6z" fill="var(--brass-hi)" />
        {state.era === 'canal' ? (
          <g><circle r="11" fill="var(--plate)" stroke="var(--brass)" strokeWidth="1.4" /><path d="M-7 1H7L5 5H-5zM-4-3h5v3h-5zM-7 7q2-1.6 3.5 0T0 7t3.5 0T7 7" fill="var(--accent-text)" stroke="var(--accent-text)" strokeWidth="0.6" /></g>
        ) : (
          <g><circle r="11" fill="var(--plate)" stroke="var(--brass)" strokeWidth="1.4" /><circle r="7" fill="none" stroke="var(--accent-text)" strokeWidth="1.8" /><path d="M-7 0H7M0-7V7M-5-5 5 5M5-5-5 5" stroke="var(--accent-text)" strokeWidth="1" /></g>
        )}
      </g>
      <g transform="translate(0 86)">
        <path d="M8 0h116l8 8v58l-8 8H8l-8-8V8z" fill="var(--plate)" stroke="var(--brass)" strokeWidth="2.4" />
        <path d="M11 5h110l6 6v52l-6 6H11l-6-6V11z" fill="none" stroke="var(--brass)" strokeWidth="0.9" />
        {[[10, 10], [122, 10], [10, 64], [122, 64]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2" fill="var(--brass-hi)" stroke="var(--brass-lo)" strokeWidth="0.7" />)}
        <text x="66" y="27" fontSize="18" fontWeight="700" fill="var(--ink)" fontFamily="var(--font-display)">{t(`era.${state.era}`)}</text>
        <text x="66" y="44" fontSize="14.5" fontWeight="700" fill="var(--accent-text)" fontFamily="var(--font-display)">{t(`era.years.${state.era}`)}</text>
        <text x="66" y="62" fontSize="14.5" fill="var(--ink)">{t('table.round', { n: state.round, m: rounds })}</text>
      </g>
    </g>
  );
}

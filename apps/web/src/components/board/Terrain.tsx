import { memo } from 'react';
import { ROUNDS_PER_ERA, type BrassState, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import { BOARD_HEIGHT, BOARD_WIDTH } from './geometry';

const CONTOURS = [
  'M480 40q90 60 40 130t30 110 130 20 60-130 90-130',
  'M508 52q70 60 28 118t30 86 92 14 52-108 60-108',
  'M30 500q60-60 30-150T130 190',
  'M690 560q70-60 160-20t170-30',
  'M700 580q70-50 150-14t170-20',
  'M520 780q60 30 130-10t130 40 90 90',
  'M330 560q-40 60 20 100t10 100',
  'M150 660q-60 50-20 120',
  'M900 300q70 40 60 110t70 80',
  'M925 292q80 40 70 112t60 70',
];

/** Landscape under the network: hill contours, the Severn and the Trent, and a survey grid. */
export const Terrain = memo(function Terrain() {
  return (
    <g aria-hidden>
      <defs>
        <clipPath id="frame"><rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="10" /></clipPath>
        <pattern id="survey" width="64" height="64" patternUnits="userSpaceOnUse">
          <path d="M64 0H0V64" fill="none" stroke="var(--grid)" strokeWidth="1.5" />
        </pattern>
        <radialGradient id="hearth" cx="0.6" cy="0.7" r="0.6">
          <stop offset="0" stopColor="var(--land-high)" />
          <stop offset="1" stopColor="var(--land)" />
        </radialGradient>
      </defs>
      <rect x="-1400" y="-1100" width="4100" height="3200" fill="var(--bg)" />
      <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="10" fill="url(#hearth)" />
      <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="10" fill="url(#survey)" />
      <g clipPath="url(#frame)">
      {CONTOURS.map((d) => <path key={d} d={d} fill="none" stroke="var(--contour)" strokeWidth="2" />)}
      <g fill="none" stroke="var(--river)" strokeLinecap="round">
        <path strokeWidth="16" d="M6 380Q60 470 90 520T150 650t30 110 10 130 90 62" />
        <path strokeWidth="11" d="M330 8q-20 110 0 190t10 110 110 130 180-40 190-70 110-110 120-120" />
        <path strokeWidth="6" d="M640 300q-30 80 60 150t60 120M1040 640q-90 60-110 180t-140 90" />
      </g>
      </g>
      <rect x="7" y="7" width={BOARD_WIDTH - 14} height={BOARD_HEIGHT - 14} rx="7" fill="none" stroke="var(--brass)" strokeWidth="2.5" />
    </g>
  );
});

export function Cartouche({ state }: { state: BrassState }) {
  const t = useT();
  const rounds = ROUNDS_PER_ERA[state.players.length as PlayerCount];
  return (
    <g transform="translate(28 168)" textAnchor="middle" data-testid="board-era" data-era={state.era}>
      <g transform="translate(60 40)" aria-hidden>
        <circle r="35" fill="none" stroke="var(--brass)" strokeWidth="1.5" />
        <path d="M0-33 6 0 0 33-6 0z" fill="var(--brass)" />
        <path d="M-33 0 0-6 33 0 0 6z" fill="var(--brass)" opacity="0.55" />
      </g>
      <text x="60" y="106" fontSize="20" fontWeight="700" fill="var(--ink)" fontFamily="var(--font-display)">{t(`era.${state.era}`)}</text>
      <text x="60" y="128" fontSize="14" fill="var(--muted)">{t('table.round', { n: state.round, m: rounds })}</text>
    </g>
  );
}

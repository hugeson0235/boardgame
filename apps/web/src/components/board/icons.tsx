import type { ReactNode } from 'react';
import type { Industry, MerchantType } from '@boardgame/game-brass-birmingham';

/** One 24×24 pictogram per industry, drawn in `currentColor`. */
const GLYPHS: Record<Industry, ReactNode> = {
  // Thread bobbin
  cotton: (
    <>
      <path d="M5 2.5h14v3.6h-2.6v11.8H19v3.6H5v-3.6h2.6V6.1H5z" />
      <path d="M8.6 8.4h6.8M8.6 11h6.8M8.6 13.6h6.8M8.6 16.2h6.8" stroke="var(--glyph-cut, #0006)" strokeWidth="1.1" />
    </>
  ),
  // Packing crate
  manufacturer: (
    <path fillRule="evenodd" d="M3 4h18v16H3zM5.6 6.6v10.8h12.8V6.6zm.6 0h3.1L12 9.9l2.7-3.3h3.1L13.7 12l4.1 5.4h-3.1L12 14.1l-2.7 3.3H6.2l4.1-5.4z" />
  ),
  // Handled vase
  pottery: (
    <path fillRule="evenodd" d="M8.5 2.5h7v2.2c0 1 .6 1.7 1.5 2.5h2.6v5.5h-1.2c-.2 3.8-2.2 6.3-3.6 7v1.8H9.2v-1.8c-1.4-.7-3.4-3.2-3.6-7H4.4V7.2H7c.9-.8 1.5-1.5 1.5-2.5zM6 8.6v2.7h.1c.1-1 .3-1.9.7-2.7zm12 0h-.8c.4.8.6 1.7.7 2.7h.1z" />
  ),
  // Loaded mine cart
  coal: (
    <>
      <path d="M5 8.6 7 5l3 .7L12.4 3l3.2 2.2 2.6-.2L20 8.6z" />
      <path d="M2.4 9.8h19.2L19 17.2H5z" />
      <circle cx="8" cy="19.4" r="2.2" /><circle cx="16" cy="19.4" r="2.2" />
    </>
  ),
  // Anvil
  iron: <path d="M2 6.4h5V5h15v3.4c-3.2.2-6 1.6-6.4 4.2 0 1.6 1.2 2.6 3 3.2V19H6.2v-3.2c1.9-.6 3.1-1.6 3.1-3.2C5.4 12.4 2.7 10.2 2 6.4z" />,
  // Tankard
  brewery: (
    <path fillRule="evenodd" d="M4.2 6.2a2.8 2.8 0 0 1 3-3.4 3.4 3.4 0 0 1 5.8-.3 2.9 2.9 0 0 1 3.3 3.7v1.3h1.9A2.8 2.8 0 0 1 21 10.3v4.4a2.8 2.8 0 0 1-2.8 2.8h-1.9v4H4.2zm12.1 3.7v5.2h1.5a.8.8 0 0 0 .8-.8v-3.6a.8.8 0 0 0-.8-.8zM7 9.2v9h1.7v-9zm4.3 0v9H13v-9z" />
  ),
};

interface IconProps {
  industry: Industry;
  size?: number;
  x?: number;
  y?: number;
  className?: string;
}
export function IndustryIcon({ industry, size = 24, x, y, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} x={x} y={y} fill="currentColor" className={className} aria-hidden>
      {GLYPHS[industry]}
    </svg>
  );
}

/** Oak staves, brass hoops and a lit left side. */
export function Barrel({ x = 0, y = 0, size = 16 }: { x?: number; y?: number; size?: number }) {
  return (
    <svg viewBox="0 0 16 20" x={x} y={y} width={size} height={size * 1.25} aria-hidden>
      <path d="M3 2h10q3 8 0 16.6H3Q0 10 3 2z" fill="var(--barrel)" stroke="#2b1a08" strokeWidth="1.2" />
      <path d="M3.6 2.6h2.6q-1.7 7.4 0 15.4H3.6q-2.4-7.7 0-15.4z" fill="#fff" opacity="0.2" />
      <path d="M12.4 2.6h-2q1.5 7.4 0 15.4h2q2.4-7.7 0-15.4z" fill="#000" opacity="0.22" />
      <path d="M6.2 2.4q-1.6 8 0 16M9.8 2.4q1.6 8 0 16" fill="none" stroke="#2b1a08" strokeWidth="0.7" opacity="0.75" />
      <path d="M2 6.6q6 1.5 12 0M2 13.8q6 1.5 12 0" fill="none" stroke="#2b1a08" strokeWidth="2.7" />
      <path d="M2 6.5q6 1.5 12 0M2 13.7q6 1.5 12 0" fill="none" stroke="#e3bd68" strokeWidth="1.5" />
      <ellipse cx="8" cy="2.4" rx="5" ry="1.5" fill="#d8a765" stroke="#2b1a08" strokeWidth="0.9" />
    </svg>
  );
}
/** A cube seen from its front corner: lit top, plain left face, shaded right face. */
export function Cube({ kind, x = 0, y = 0, size = 10 }: { kind: 'coal' | 'iron'; x?: number; y?: number; size?: number }) {
  const coal = kind === 'coal';
  return (
    <svg viewBox="0 0 10 10" x={x} y={y} width={size} height={size} aria-hidden>
      <path d="M5 .5 9.3 2.7v4.7L5 9.6.7 7.4V2.7z" fill={coal ? 'var(--cube-coal)' : 'var(--cube-iron)'} />
      <path d="M5 .5 9.3 2.7 5 4.9.7 2.7z" fill="#fff" opacity={coal ? 0.3 : 0.36} />
      <path d="M9.3 2.7v4.7L5 9.6V4.9z" fill="#000" opacity="0.3" />
      <path d="M.7 2.7 5 4.9l4.3-2.2M5 4.9v4.7" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="0.45" />
      <path d="M5 .5 9.3 2.7v4.7L5 9.6.7 7.4V2.7z" fill="none" stroke={coal ? 'var(--cube-coal-edge)' : '#5a240c'} strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}

const GOODS = ['cotton', 'manufacturer', 'pottery'] as const;
export function MerchantGlyph({ type, size }: { type: MerchantType; size: number }) {
  if (type === 'blank') return <path d={`M${size * 0.3} ${size / 2}h${size * 0.4}`} stroke="currentColor" strokeWidth="2.5" opacity="0.6" />;
  if (type !== 'any') return <IndustryIcon industry={type} size={size * 0.68} x={size * 0.16} y={size * 0.1} />;
  return (
    <>
      <IndustryIcon industry={GOODS[0]} size={size * 0.42} x={size * 0.05} y={size * 0.05} />
      <IndustryIcon industry={GOODS[1]} size={size * 0.42} x={size * 0.53} y={size * 0.05} />
      <IndustryIcon industry={GOODS[2]} size={size * 0.42} x={size * 0.12} y={size * 0.52} />
    </>
  );
}

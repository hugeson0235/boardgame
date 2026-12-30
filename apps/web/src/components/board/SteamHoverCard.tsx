import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Locale } from '../../i18n';
import '../../styles/steam-bottom.css';

export interface SteamHoverInfo {
  title: string;
  subtitle?: string;
  lines?: string[];
  /** Where the pointer entered, in viewport pixels. */
  x: number;
  y: number;
}
export type OnHover = (info: SteamHoverInfo | null) => void;

/** Words that appear on the cards alone. Everything else comes from the shared strings. */
const TEXT = {
  canal: ['운하', 'Canal'],
  rail: ['철도', 'Railway'],
  railOnly: ['철도 시대 전용', 'Rail Era only'],
  canalOnly: ['운하 시대 전용', 'Canal Era only'],
  owner: ['소유: {n}', 'Owner: {n}'],
  unowned: ['주인 없음', 'Unclaimed'],
  site: ['빈 건설 칸', 'Empty building site'],
  flipped: ['뒤집힘', 'Flipped'],
  unflipped: ['아직 뒤집히지 않음', 'Not flipped yet'],
  price: ['현재가 £{n}', 'Price £{n}'],
} satisfies Record<string, [ko: string, en: string]>;
export const hoverText = (key: keyof typeof TEXT, locale: Locale, n: string | number = '') =>
  TEXT[key][locale === 'ko' ? 0 : 1].replace('{n}', String(n));

/** Handlers for something that explains itself under the pointer. Without `onHover` it stays inert, and touch never triggers it. */
export function hoverTarget(onHover: OnHover | undefined, describe: () => Omit<SteamHoverInfo, 'x' | 'y'>) {
  if (!onHover) return {};
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') onHover({ ...describe(), x: event.clientX, y: event.clientY });
    },
    onPointerLeave: () => onHover(null),
  };
}

/** How long after one card closes the next may open without waiting. */
const WARM_MS = 160;

/**
 * Holds a card back until the pointer has rested for a moment, and drops it as soon as the pointer
 * leaves, presses or scrolls. `onHover` keeps its identity, so memoized boards do not redraw.
 */
export function useHoverCard(delayMs = 200) {
  const [info, setInfo] = useState<SteamHoverInfo | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const pointer = useRef({ x: 0, y: 0, pressed: false });
  const shown = useRef(false);
  const closedAt = useRef(-Infinity);
  /** True until the pointer itself moves: a map that slides under a resting hand explains nothing. */
  const resting = useRef(true);
  const under = useRef<SteamHoverInfo | null>(null);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!shown.current) return;
    shown.current = false;
    closedAt.current = performance.now();
    setInfo(null);
  }, []);
  const onHover = useCallback<OnHover>((next) => {
    under.current = resting.current ? next : null;
    if (!next || pointer.current.pressed) return clear();
    if (resting.current) return;
    window.clearTimeout(timer.current);
    pointer.current.x = next.x;
    pointer.current.y = next.y;
    const show = () => {
      shown.current = true;
      setInfo({ ...next, x: pointer.current.x, y: pointer.current.y });
    };
    if (shown.current || performance.now() - closedAt.current < WARM_MS) show();
    else timer.current = window.setTimeout(show, delayMs);
  }, [clear, delayMs]);

  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => {
      const moved = event.clientX !== pointer.current.x || event.clientY !== pointer.current.y;
      pointer.current.x = event.clientX;
      pointer.current.y = event.clientY;
      pointer.current.pressed = event.buttons !== 0;
      if (!moved || !resting.current) return;
      resting.current = false;
      if (under.current) onHover({ ...under.current, x: event.clientX, y: event.clientY });
    };
    /** The player asked for something else, so the next card waits its full turn. */
    const dismiss = () => {
      clear();
      closedAt.current = -Infinity;
      resting.current = true;
    };
    const press = () => {
      pointer.current.pressed = true;
      dismiss();
    };
    const release = () => { pointer.current.pressed = false; };
    const options = { capture: true, passive: true };
    const dismissals = ['wheel', 'keydown', 'blur'] as const;
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerdown', press, options);
    window.addEventListener('pointerup', release, options);
    window.addEventListener('pointercancel', release, options);
    for (const type of dismissals) window.addEventListener(type, dismiss, options);
    document.documentElement.addEventListener('pointerleave', clear);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('pointermove', move, options);
      window.removeEventListener('pointerdown', press, options);
      window.removeEventListener('pointerup', release, options);
      window.removeEventListener('pointercancel', release, options);
      for (const type of dismissals) window.removeEventListener(type, dismiss, options);
      document.documentElement.removeEventListener('pointerleave', clear);
    };
  }, [clear, onHover]);

  return { info, onHover };
}

const MARGIN = 8;
const AWAY = { x: 18, y: 20 };
/** Beside the pointer, on whichever side has the room. */
function beside(pointer: number, size: number, limit: number, away: number) {
  const after = pointer + away;
  const start = after + size + MARGIN <= limit ? after : pointer - away - size;
  return Math.round(Math.max(MARGIN, Math.min(limit - size - MARGIN, start)));
}

const Corner = () => (
  <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden>
    <path d="M1 17V6q0-5 5-5h11" />
    <path d="M4.5 13V8.5q0-4 4-4H13M4.5 8.5q3.2-.2 4-4" />
    <circle cx="4.5" cy="14.5" r="1" /><circle cx="14.5" cy="4.5" r="1" />
  </svg>
);

/**
 * Steam's plum hover card. It follows the pointer without rendering again, and lets every event through.
 * Purely visual: whatever it describes carries the same words in its own accessible name.
 */
export function SteamHoverCard({ info }: { info: SteamHoverInfo | null }) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = card.current;
    if (!info || !element) return;
    const { offsetWidth, offsetHeight } = element;
    const place = (x: number, y: number) => {
      element.style.left = `${beside(x, offsetWidth, window.innerWidth, AWAY.x)}px`;
      element.style.top = `${beside(y, offsetHeight, window.innerHeight, AWAY.y)}px`;
    };
    const follow = (event: globalThis.PointerEvent) => place(event.clientX, event.clientY);
    place(info.x, info.y);
    window.addEventListener('pointermove', follow, { passive: true });
    return () => window.removeEventListener('pointermove', follow);
  }, [info]);
  if (!info) return null;
  return createPortal(
    <div ref={card} className="steam-hover-card" data-testid="steam-hover-card" aria-hidden>
      <Corner /><Corner /><Corner /><Corner />
      <p className="steam-hover-title">{info.title}</p>
      {(info.subtitle || !!info.lines?.length) && <hr />}
      {info.subtitle && <p className="steam-hover-subtitle">{info.subtitle}</p>}
      {info.lines?.map((line) => <p key={line} className="steam-hover-line">{line}</p>)}
    </div>,
    document.body,
  );
}

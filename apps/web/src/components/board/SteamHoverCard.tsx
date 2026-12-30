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
  /** What the card must not cover, measured once as the pointer entered: the whole town, or a small area on a long route. */
  source: Rect;
}
interface Rect { left: number; top: number; right: number; bottom: number }
/** What the thing under the pointer says about itself. The rest is measured. */
export type HoverText = Omit<SteamHoverInfo, 'x' | 'y' | 'source'>;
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

const PLACES = '[data-testid^="city-"], [data-testid^="merchant-city-"]';
/** Handlers for something that explains itself under the pointer. Without `onHover` it stays inert, and touch never triggers it. */
export function hoverTarget(onHover: OnHover | undefined, describe: () => HoverText) {
  if (!onHover) return {};
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const { clientX: x, clientY: y } = event;
      const target = event.currentTarget;
      // A route can cross half the map. Only the stretch being pointed at has to stay in view.
      const source = target.matches('[data-testid^="link-"]') ? { left: x - 24, top: y - 24, right: x + 24, bottom: y + 24 }
        : (target.closest(PLACES) ?? target).getBoundingClientRect();
      onHover({ ...describe(), x, y, source });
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
const GAP = 10;
/** Every town, and every piece of the table's frame. The card would rather lie on open country than on any of them. */
const NEIGHBORS = `[data-testid="svg-board"] :is(${PLACES}), .steam-plaque, .steam-column, .steam-rail, .steam-arc, .steam-crest, .steam-tabs, .fan-slot`;
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Beside, above or below the source, wherever the card hides the least of the table. */
function placeCard(source: Rect, width: number, height: number): { x: number; y: number } {
  const neighbors = Array.from(document.querySelectorAll(NEIGHBORS), (element) => element.getBoundingClientRect());
  const { innerWidth, innerHeight } = window;
  const within = (at: number, size: number, limit: number) => Math.max(MARGIN, Math.min(limit - size - MARGIN, at));
  const middle = { x: (source.left + source.right - width) / 2, y: (source.top + source.bottom - height) / 2 };
  const down = [middle.y, source.top, source.bottom - height];
  const along = [middle.x, source.left, source.right - width];
  const candidates = [
    ...down.map((y) => ({ x: source.right + GAP, y })), ...down.map((y) => ({ x: source.left - GAP - width, y })),
    ...along.map((x) => ({ x, y: source.top - GAP - height })), ...along.map((x) => ({ x, y: source.bottom + GAP })),
  ];
  let best = candidates[0]!;
  let lowest = Infinity;
  candidates.forEach((candidate, i) => {
    const x = within(candidate.x, width, innerWidth);
    const y = within(candidate.y, height, innerHeight);
    const card = { left: x, top: y, right: x + width, bottom: y + height };
    // The source counts far more than anything else, and among equals the first side wins.
    const score = overlap(card, source) * 1000 + neighbors.reduce((sum, rect) => sum + overlap(card, rect), 0) + i;
    if (score < lowest) [lowest, best] = [score, { x, y }];
  });
  return best;
}

const Corner = () => (
  <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden>
    <path d="M1 17V6q0-5 5-5h11" />
    <path d="M4.5 13V8.5q0-4 4-4H13M4.5 8.5q3.2-.2 4-4" />
    <circle cx="4.5" cy="14.5" r="1" /><circle cx="14.5" cy="4.5" r="1" />
  </svg>
);

/**
 * Steam's plum hover card. It takes its place once and stays there until it is put away, and lets every event through.
 * Purely visual: whatever it describes carries the same words in its own accessible name.
 */
export function SteamHoverCard({ info }: { info: SteamHoverInfo | null }) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = card.current;
    if (!info || !element) return;
    const { x, y } = placeCard(info.source, element.offsetWidth, element.offsetHeight);
    element.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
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

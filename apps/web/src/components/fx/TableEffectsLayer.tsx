import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
  type CSSProperties, type RefObject,
} from 'react';
import type { BrassState } from '@boardgame/game-brass-birmingham';
import { useLocale } from '../../i18n';
import { playerColor } from '../../lib/colors';
import {
  boardMatrix, boardPoint, projectPoint, REDUCED_MOTION, slotCenter, type FxEvent, type FxPointRef,
} from '../../lib/fxTypes';
import { diffStateToFx, isForwardStep } from '../../lib/stateDiffFx';
import { useDraftStore } from '../../store/draftStore';
import type { TableMode } from '../../store/gameStore';
import { SLOT, type Point } from '../board/geometry';
import { Barrel, Cube } from '../board/icons';
import '../../styles/fx.css';

type CardRect = { x: number; y: number; width: number; height: number };

interface Position {
  state: BrassState;
  positionKey: string;
  mode: TableMode;
  suppress?: boolean;
}

export interface TableEffectsLayerProps extends Position {
  svgRef: RefObject<SVGSVGElement | null>;
  lastCardRect?: CardRect | null;
  /** Whose cards lie at the foot of the screen. Everyone else's leave from their plaque, face down. */
  handOwnerId?: string | null;
}

function watchMotion(change: () => void) {
  const reduced = window.matchMedia(REDUCED_MOTION);
  document.addEventListener('visibilitychange', change);
  reduced.addEventListener('change', change);
  return () => {
    document.removeEventListener('visibilitychange', change);
    reduced.removeEventListener('change', change);
  };
}
const motionAllowed = () => !document.hidden && !window.matchMedia(REDUCED_MOTION).matches;

/** Both overlays advance their baseline even on suppressed steps. Null cancels any pending effects. */
export function useFxStep({ state, positionKey, mode, suppress }: Position, step: (before: BrassState | null) => void) {
  const motion = useSyncExternalStore(watchMotion, motionAllowed, () => false);
  const active = motion && !suppress;
  const previous = useRef({ state, positionKey, mode, active });
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { state, positionKey, mode, active };
    if (mode !== last.mode || (!active && last.active)) return step(null);
    if (positionKey === last.positionKey) return;
    step(active && isForwardStep(last.positionKey, positionKey) ? last.state : null);
  });
}

type Particle = Exclude<FxEvent, { kind: 'banner' }>;
type Batch = { key: string; events: Particle[]; card: CardRect | null; owner: string | null };
type Placement = { event: Particle; style: CSSProperties; hidden?: boolean };
const center = (rect: CardRect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

function projectBatch({ events, card, owner }: Batch, svg: SVGSVGElement | null): Placement[] {
  const matrix = boardMatrix(svg);
  const banner = document.querySelector('.fx-velvet')?.getBoundingClientRect();
  const anchors = new Map<string, Point>();
  const rows = new Map<string, number>();
  const placements: Placement[] = [];
  let resourceIndex = 0;

  function anchor(name: string) {
    const cached = anchors.get(name);
    if (cached) return cached;
    const rect = document.querySelector(`[data-fx-anchor="${CSS.escape(name)}"]`)?.getBoundingClientRect();
    if (rect?.width && rect.height) {
      const point = center(rect);
      // A tucked hand lies mostly below the screen. What can be seen of it is where its cards are.
      if (name === 'hand') point.y = (Math.max(0, rect.top) + Math.min(window.innerHeight, rect.bottom)) / 2;
      anchors.set(name, point);
      return point;
    }
    // The bank has no permanent HUD element. Pay out from the right edge of the table.
    if (name === 'bank') return { x: window.innerWidth - 28, y: window.innerHeight * 0.3 };
  }

  function resolve(ref: FxPointRef) {
    if (ref.kind === 'anchor') return anchor(ref.name);
    if (ref.kind === 'market') {
      const dock = anchor(`market-${ref.resource}`);
      if (dock) return dock;
    }
    if (matrix) return projectPoint(boardPoint(ref), matrix);
  }

  for (const event of events) {
    let origin: Point | undefined;
    let target: Point | undefined;
    let size: number | undefined;
    let delay = 0;
    let textX = 0;
    let textY = 0;
    let hidden: boolean | undefined;
    switch (event.kind) {
      case 'tile-impact':
      case 'tile-flip-burst':
        if (!matrix) continue;
        origin = projectPoint(slotCenter(event), matrix);
        size = Math.max(24, Math.min(130, SLOT * Math.hypot(matrix.a, matrix.b)));
        break;
      case 'float-text': {
        origin = resolve(event.at);
        if (!origin) continue;
        // Stack simultaneous amounts at the same location and keep edge labels in view.
        const key = `${origin.x},${origin.y}`;
        const row = rows.get(key) ?? 0;
        rows.set(key, row + 1);
        const edge = Math.max(60, event.text.length * 5);
        textX = Math.max(edge, Math.min(window.innerWidth - edge, origin.x)) - origin.x;
        textY = origin.y < 160 ? 55 + row * 30 : -20 - row * 30;
        // Reserve the banner's resting span, even when measuring it mid-glide.
        if (banner && Math.abs(origin.x - window.innerWidth / 2) < banner.width / 2 + edge) {
          const y = origin.y + textY;
          if (origin.y < banner.top && origin.y < 160) {
            const above = banner.top - 18 - row * 30;
            textY = (above >= 52 ? above : banner.bottom + 55 + row * 30) - origin.y;
          } else if (y > banner.top - 16 && y < banner.bottom + 54) {
            textY = banner.bottom + 55 + row * 30 - origin.y;
          }
        }
        delay = 110 + row * 48;
        break;
      }
      case 'card-fly': {
        const own = event.playerId === owner;
        hidden = !own;
        const hand = (own ? anchor('hand') : undefined) ?? anchor(`player-${event.playerId}`);
        origin = event.from === 'hand' ? (own && card ? center(card) : hand) : anchor('deck');
        target = event.to === 'hand' ? hand : anchor('discard');
        if (!target) continue;
        delay = event.from === 'deck' ? 220 : 0;
        break;
      }
      case 'coin-fly':
      case 'resource-fly':
        origin = resolve(event.from);
        target = resolve(event.to);
        if (!target) continue;
        delay = event.kind === 'coin-fly' ? 60 : resourceIndex++ * 45;
        break;
    }
    if (!origin) continue;
    const dx = target ? target.x - origin.x : 0;
    const dy = target ? target.y - origin.y : 0;
    const arc = Math.min(145, Math.max(34, Math.hypot(dx, dy) * 0.2), Math.min(origin.y, target?.y ?? Infinity) * 0.8);
    placements.push({ event, hidden, style: {
      left: origin.x, top: origin.y,
      '--fx-dx': `${dx}px`, '--fx-dy': `${dy}px`, '--fx-arc': `${arc}px`, '--fx-delay': `${delay}ms`,
      '--fx-text-x': `${textX}px`, '--fx-text-y': `${textY}px`,
      '--fx-size': size && `${size}px`,
      '--fx-rim': event.kind === 'tile-impact' ? playerColor(event.color) : undefined,
    } as CSSProperties });
  }
  return placements;
}

function ParticleArt({ event, hidden }: { event: Particle; hidden?: boolean }) {
  switch (event.kind) {
    case 'tile-impact': return <span className="fx-ring" />;
    case 'tile-flip-burst':
      return Array.from({ length: 10 }, (_, i) => (
        <span className="fx-ray" key={i} style={{ transform: `rotate(${i * 36 + 11}deg)` }}>
          <i style={{ animationDelay: `${200 + (i % 3) * 39}ms` }} />
        </span>
      ));
    case 'float-text':
      return <>
        {event.at.kind === 'link' && <span className="fx-ring" />}
        <span className="fx-amount" data-tone={event.tone}>{event.text}</span>
      </>;
    case 'coin-fly':
    case 'resource-fly':
    case 'card-fly': {
      const count = event.kind === 'coin-fly' ? Math.min(5, 3 + Math.floor(event.amount / 10)) : Math.min(5, event.count);
      return Array.from({ length: count }, (_, i) => (
        <span key={i} className="fx-flight" style={{ '--fx-index': i } as CSSProperties}>
          <span className="fx-token">
            {event.kind === 'card-fly' && <span className="fx-card" data-side={event.from === 'hand' && !hidden ? 'face' : 'back'} />}
            {event.kind === 'coin-fly' && <span className="fx-coin" />}
            {event.kind === 'resource-fly' && (event.resource === 'beer'
              ? <Barrel size={21} /> : <Cube kind={event.resource} size={23} />)}
          </span>
        </span>
      ));
    }
  }
}

function Burst({ batch, svgRef, remove }: {
  batch: Batch; svgRef: TableEffectsLayerProps['svgRef']; remove: (key: string) => void;
}) {
  const [placements, setPlacements] = useState<Placement[]>([]);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    const project = () => setPlacements(projectBatch(batch, svg));
    project();
    // Re-aim flights if the board moves during their short lifetime.
    const observer = new MutationObserver(project);
    if (svg) {
      // A moving camera changes only the transform, and commits the viewBox when it stops.
      observer.observe(svg, { attributes: true, attributeFilter: ['viewBox', 'style'] });
      const map = svg.querySelector(':scope > g[transform]');
      if (map) observer.observe(map, { attributes: true, attributeFilter: ['transform'] });
    }
    window.addEventListener('resize', project);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', project);
    };
  }, [batch, svgRef]);
  useEffect(() => {
    const timer = window.setTimeout(() => remove(batch.key), 1150);
    return () => window.clearTimeout(timer);
  }, [batch.key, remove]);

  return placements.map(({ event, style, hidden }) => (
    <span key={event.id} className="fx-origin" style={style} data-fx={event.kind} data-to={event.kind === 'card-fly' ? event.to : undefined}>
      <ParticleArt event={event} hidden={hidden} />
    </span>
  ));
}

export function TableEffectsLayer(props: TableEffectsLayerProps) {
  const { state, positionKey, svgRef, lastCardRect, handOwnerId = null } = props;
  const locale = useLocale();
  const [batches, setBatches] = useState<Batch[]>([]);
  const remove = useCallback((key: string) => setBatches((all) => all.filter((batch) => batch.key !== key)), []);
  const usedCard = useRef<CardRect | null>(null);
  const seat = useRef(handOwnerId);

  useFxStep(props, (before) => {
    const draft = useDraftStore.getState() as { lastCardRect?: CardRect | null };
    const rect = lastCardRect === undefined ? draft.lastCardRect : lastCardRect;
    const card = rect && rect !== usedCard.current ? rect : null;
    usedCard.current = rect ?? null;
    if (!before) return setBatches([]);
    const events = diffStateToFx(before, state, locale).filter((e) => e.kind !== 'banner');
    if (events.length) setBatches((all) => [...all, { key: positionKey, events, card, owner: seat.current }]);
  });
  // On a shared device the hand has already passed on when a move is drawn, so the last one is remembered.
  useLayoutEffect(() => { seat.current = handOwnerId; });

  return (
    <div className="fixed inset-0 z-30 pointer-events-none overflow-hidden" aria-hidden="true" data-testid="table-fx-layer">
      {batches.map((batch) => <Burst key={batch.key} batch={batch} svgRef={svgRef} remove={remove} />)}
    </div>
  );
}

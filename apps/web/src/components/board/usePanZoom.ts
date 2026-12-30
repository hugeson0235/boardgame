import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useDraftStore } from '../../store/draftStore';
import { MAP_HEIGHT, MAP_WIDTH, type Point } from './geometry';

export interface CameraHandle {
  panTo(point: Point, targetZoom?: number): void;
  /** Moves to a point and enlarges the map by a factor on the way. */
  closeIn(point: Point, factor: number): void;
  setOverview(): void;
  isOverview(): boolean;
  zoomIn(): void;
  zoomOut(): void;
}

/** The world point at the center of the viewport, and zoom relative to cover. */
interface View extends Point { k: number }
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.5;
const DRAG_THRESHOLD = 5;
const DURATION_MS = 340;
/** Wheels and arrow keys have no release event, so a pause this long ends the gesture. */
const SETTLE_MS = 120;
/** Keys that show someone is steering by keyboard. */
const GUIDE_KEYS = new Set([
  'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', '0', '+', '-', '=', 'Enter', ' ',
]);

// Clamp the camera center, so even the outermost towns can move past screen center.
function clamp({ x, y, k }: View): View {
  const limit = (value: number, size: number) => Math.max(-size * 0.1, Math.min(size * 1.1, value));
  return { x: limit(x, MAP_WIDTH), y: limit(y, MAP_HEIGHT), k };
}

/**
 * The camera. While it moves, the board is one finished picture that the compositor slides and
 * scales: React does not render and the `viewBox` does not change. When it comes to rest the view is
 * committed once, and the browser redraws the map sharply at its new position.
 *
 * `svg` is the board, `ground` the painted land under it in map units, and `stage` the unmoving box around it that receives the pointer.
 * `scale` is the number of CSS pixels per map unit at zoom 1.
 */
export function usePanZoom(
  svg: RefObject<SVGSVGElement | null>, ground: RefObject<HTMLElement | null>, stage: RefObject<HTMLElement | null>,
  overview: View, scale: number,
) {
  // A null position is the whole map, fitted between the controls. It follows resizes and the drawer.
  const [position, setPosition] = useState<View | null>(null);
  const view = position ?? overview;
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  /** What the last render drew, for handlers that outlive it. */
  const drawn = useRef({ position, view, overview, scale });
  /** Where the camera is right now, or null at rest. */
  const moving = useRef<View | null>(null);
  /** Set between asking React for the final view and its commit, which a new gesture may overtake. */
  const resting = useRef(false);
  const glide = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const idle = useRef<number | undefined>(undefined);

  /** Moves the finished picture from where it was drawn to where the camera is. */
  const place = useCallback(() => {
    const board = svg.current;
    if (!board || !ground.current) return;
    const live = moving.current;
    const { view: base, scale } = drawn.current;
    const { x, y, k } = live ?? base;
    const zoom = scale * k;
    ground.current.style.transform = `translate3d(${-x * zoom}px, ${-y * zoom}px, 0) scale(${zoom})`;
    if (!live) {
      board.style.transform = '';
      return;
    }
    board.style.transform =
      `translate3d(${(base.x - live.x) * zoom}px, ${(base.y - live.y) * zoom}px, 0) scale(${live.k / base.k})`;
  }, [svg, ground]);

  const stopGlide = useCallback(() => {
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    glide.current = null;
  }, []);

  /** Ends the movement. The transform is dropped in the same commit that draws the new view. */
  const rest = useCallback((next: View | null) => {
    stopGlide();
    window.clearTimeout(idle.current);
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const { position, view } = drawn.current;
    const target = next ?? drawn.current.overview;
    const unchanged = (next === null) === (position === null)
      && target.x === view.x && target.y === view.y && target.k === view.k;
    if (unchanged) {
      // React would skip the render that puts the picture back.
      moving.current = null;
      place();
    } else {
      resting.current = true;
      setPosition(next);
    }
  }, [place, stopGlide]);
  const settle = useCallback(() => {
    if (moving.current) rest(moving.current);
  }, [rest]);
  const settleSoon = useCallback(() => {
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(settle, SETTLE_MS);
  }, [settle]);

  useLayoutEffect(() => {
    drawn.current = { position, view, overview, scale };
    if (resting.current) moving.current = null;
    resting.current = false;
    place();
  }, [position, view, overview, scale, place]);

  const moveTo = useCallback((next: View | null) => {
    const { overview, view } = drawn.current;
    const from = moving.current ?? view;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return rest(next);
    stopGlide();
    window.clearTimeout(idle.current);
    resting.current = false;
    moving.current = from;
    const target = next ?? overview;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, (now - start) / DURATION_MS);
      if (t >= 1) return rest(next);
      const ease = 1 - (1 - t) ** 3;
      moving.current = {
        x: from.x + (target.x - from.x) * ease,
        y: from.y + (target.y - from.y) * ease,
        k: from.k + (target.k - from.k) * ease,
      };
      place();
      glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, [place, rest, stopGlide]);

  // Apply translation and pinch together, preserving the world point under the pointer.
  const gesture = useCallback((dx: number, dy: number, factor = 1, anchor?: Point) => {
    stopGlide();
    const { view, scale } = drawn.current;
    const v = moving.current ?? view;
    // Fit can be below the manual zoom range on wide or portrait screens.
    const k = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, v.k), v.k * factor));
    if (!dx && !dy && k === v.k) return;
    const ratio = v.k / k;
    const unit = 1 / (scale * v.k);
    let ax = 0;
    let ay = 0;
    if (anchor) {
      const { left, top, width, height } = stage.current!.getBoundingClientRect();
      ax = anchor.x - left - width / 2;
      ay = anchor.y - top - height / 2;
    }
    resting.current = false;
    moving.current = clamp({
      x: v.x + ax * unit * (1 - ratio) - dx * unit * ratio,
      y: v.y + ay * unit * (1 - ratio) - dy * unit * ratio,
      k,
    });
    // Pointers can report more often than the screen refreshes.
    frame.current ??= requestAnimationFrame(() => {
      frame.current = null;
      place();
    });
  }, [place, stage, stopGlide]);

  useEffect(() => {
    const element = stage.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (useDraftStore.getState().draggingCardId !== null) return;
      gesture(0, 0, Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), { x: event.clientX, y: event.clientY });
      if (!pointers.current.size) settleSoon();
    };
    // Presses on HUD controls and cards must interrupt playback as well.
    const press = () => { if (glide.current !== null) settle(); };
    const scroll = () => {
      if (glide.current === null) return;
      stopGlide();
      settleSoon();
    };
    /*
     * A browser may show a focus from before while the pointer moves the map. So the stage says when the pointer
     * has it, and nothing for the keyboard and for assistive technology.
     */
    const pointing = () => { element.dataset.input = 'pointer'; };
    const steering = () => { delete element.dataset.input; };
    const onKey = (event: KeyboardEvent) => { if (GUIDE_KEYS.has(event.key)) steering(); };
    const onFocus = () => { if (!pointers.current.size) steering(); };
    element.addEventListener('pointerdown', pointing, true);
    element.addEventListener('wheel', pointing, { capture: true, passive: true });
    element.addEventListener('focusin', onFocus);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('wheel', scroll, true);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      stopGlide();
      window.clearTimeout(idle.current);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      element.removeEventListener('pointerdown', pointing, true);
      element.removeEventListener('wheel', pointing, true);
      element.removeEventListener('focusin', onFocus);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('wheel', scroll, true);
      element.removeEventListener('wheel', wheel);
    };
  }, [gesture, settle, settleSoon, stage, stopGlide]);

  const camera = useMemo((): CameraHandle => {
    const zoom = (factor: number) => {
      gesture(0, 0, factor);
      settle();
    };
    return {
      panTo(point, targetZoom = moving.current?.k ?? drawn.current.position?.k ?? 1) {
        if (pointers.current.size || useDraftStore.getState().draggingCardId !== null) return;
        moveTo(clamp({ ...point, k: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom)) }));
      },
      closeIn(point, factor) {
        this.panTo(point, (moving.current ?? drawn.current.view).k * factor);
      },
      setOverview: () => moveTo(null),
      isOverview: () => drawn.current.position === null && moving.current === null,
      zoomIn: () => zoom(1.35),
      zoomOut: () => zoom(1 / 1.35),
    };
  }, [gesture, moveTo, settle]);

  const release = (event: React.PointerEvent) => {
    if (pointers.current.delete(event.pointerId) && !pointers.current.size) settle();
  };
  // The map has no buttons, so its keys work from anywhere on the table that has no use for them itself.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (useDraftStore.getState().draggingCardId !== null || stage.current?.closest('[inert]')) return;
      if (document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [data-own-keys]')) return;
      const pan = (dx: number, dy: number) => {
        gesture(dx, dy);
        if (!pointers.current.size) settleSoon();
      };
      switch (event.key) {
        case 'ArrowLeft': pan(48, 0); break;
        case 'ArrowRight': pan(-48, 0); break;
        case 'ArrowUp': pan(0, 48); break;
        case 'ArrowDown': pan(0, -48); break;
        case '+': case '=': camera.zoomIn(); break;
        case '-': camera.zoomOut(); break;
        case '0': case 'Home': camera.setOverview(); break;
        default: return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera, gesture, settleSoon, stage]);
  const handlers = {
    onPointerDown(event: React.PointerEvent) {
      if (useDraftStore.getState().draggingCardId !== null || event.button !== 0) return;
      if (!pointers.current.size) dragged.current = false;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      window.clearTimeout(idle.current);
    },
    onPointerMove(event: React.PointerEvent) {
      const last = pointers.current.get(event.pointerId);
      if (!last || useDraftStore.getState().draggingCardId !== null) return;
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      if (!dragged.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      dragged.current = true;
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
        if (before > 0) gesture(dx / 2, dy / 2, after / before, { x: (last.x + other.x) / 2, y: (last.y + other.y) / 2 });
      } else {
        gesture(dx, dy);
      }
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    onClickCapture(event: React.MouseEvent) {
      if (dragged.current) event.stopPropagation();
    },
  };
  return { view, isOverview: position === null, handlers, camera };
}

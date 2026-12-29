import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useDraftStore } from '../../store/draftStore';
import { MAP_CENTER, MAP_HEIGHT, MAP_WIDTH, type Point } from './geometry';

export interface CameraHandle {
  panTo(point: Point, targetZoom?: number): void;
  setOverview(): void;
  setImmersive(): void;
  toggleOverview(): void;
  zoomIn(): void;
  zoomOut(): void;
}

/** The world point at the center of the viewport, and zoom relative to cover. */
interface View extends Point { k: number }
const HOME: View = { ...MAP_CENTER, k: 1 };
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.5;
const DRAG_THRESHOLD = 5;
const DURATION_MS = 340;

// Clamp the camera center, so even the outermost towns can move past screen center.
function clamp({ x, y, k }: View): View {
  const limit = (value: number, size: number) => Math.max(-size * 0.1, Math.min(size * 1.1, value));
  return { x: limit(x, MAP_WIDTH), y: limit(y, MAP_HEIGHT), k };
}

export function usePanZoom(svg: RefObject<SVGSVGElement | null>, overview: View) {
  // A null position follows the fit preset automatically on resize or drawer changes.
  const [position, setPosition] = useState<View | null>(HOME);
  const view = position ?? overview;
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const animation = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
  }, []);

  function moveTo(position: View | null) {
    cancel();
    const target = position ?? overview;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPosition(position);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, (now - start) / DURATION_MS);
      if (t >= 1) {
        animation.current = null;
        setPosition(position);
        return;
      }
      const ease = 1 - (1 - t) ** 3;
      setPosition({
        x: view.x + (target.x - view.x) * ease,
        y: view.y + (target.y - view.y) * ease,
        k: view.k + (target.k - view.k) * ease,
      });
      animation.current = requestAnimationFrame(step);
    };
    animation.current = requestAnimationFrame(step);
  }

  // Apply translation and pinch together, preserving the world point under the pointer.
  const gesture = useCallback((dx: number, dy: number, factor = 1, anchor?: Point) => {
    cancel();
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const point = anchor && new DOMPoint(anchor.x, anchor.y).matrixTransform(matrix.inverse());
    setPosition((position) => {
      const v = position ?? overview;
      // Fit can be below the manual zoom range on wide or portrait screens.
      const k = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, v.k), v.k * factor));
      if (!dx && !dy && k === v.k) return position;
      const ratio = v.k / k;
      return clamp({
        x: v.x + ((point?.x ?? v.x) - v.x) * (1 - ratio) - dx / matrix.a * ratio,
        y: v.y + ((point?.y ?? v.y) - v.y) * (1 - ratio) - dy / matrix.d * ratio,
        k,
      });
    });
  }, [cancel, overview, svg]);

  useEffect(() => {
    const element = svg.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (useDraftStore.getState().draggingCardId !== null) return;
      gesture(0, 0, Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), { x: event.clientX, y: event.clientY });
    };
    // Presses on HUD controls and cards must interrupt playback as well.
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('wheel', cancel, true);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancel();
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('wheel', cancel, true);
      element.removeEventListener('wheel', wheel);
    };
  }, [cancel, gesture, svg]);

  const camera: CameraHandle = {
    panTo(point, targetZoom = position?.k ?? 1) {
      if (pointers.current.size || useDraftStore.getState().draggingCardId !== null) return;
      moveTo(clamp({ ...point, k: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom)) }));
    },
    setOverview: () => moveTo(null),
    setImmersive: () => moveTo(HOME),
    toggleOverview: () => moveTo(position === null ? HOME : null),
    zoomIn: () => gesture(0, 0, 1.35),
    zoomOut: () => gesture(0, 0, 1 / 1.35),
  };

  const release = (event: React.PointerEvent) => { pointers.current.delete(event.pointerId); };
  const handlers = {
    onKeyDown(event: React.KeyboardEvent<SVGSVGElement>) {
      if (event.ctrlKey || event.metaKey || event.altKey || useDraftStore.getState().draggingCardId !== null) return;
      switch (event.key) {
        case 'ArrowLeft': gesture(48, 0); break;
        case 'ArrowRight': gesture(-48, 0); break;
        case 'ArrowUp': gesture(0, 48); break;
        case 'ArrowDown': gesture(0, -48); break;
        case '+': case '=': camera.zoomIn(); break;
        case '-': camera.zoomOut(); break;
        case 'Home': camera.setImmersive(); break;
        default: return;
      }
      event.preventDefault();
    },
    onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
      if (useDraftStore.getState().draggingCardId !== null || event.button !== 0) return;
      if (!pointers.current.size) dragged.current = false;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
      const last = pointers.current.get(event.pointerId);
      if (!last || useDraftStore.getState().draggingCardId !== null) return;
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      if (!dragged.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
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

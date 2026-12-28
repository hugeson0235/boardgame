import { useCallback, useEffect, useRef, useState } from 'react';
import { useDraftStore } from '../../store/draftStore';
import { BOARD_HEIGHT, BOARD_WIDTH } from './geometry';

interface View {
  x: number;
  y: number;
  k: number;
}
const HOME: View = { x: 0, y: 0, k: 1 };
const MIN_ZOOM = 0.9;
const MAX_ZOOM = 5;
const DRAG_THRESHOLD = 5;

function clamp({ x, y, k }: View): View {
  const limit = (value: number, size: number) => {
    const slack = size * 0.3;
    return Math.min(slack, Math.max(size - size * k - slack, value));
  };
  return { x: limit(x, BOARD_WIDTH), y: limit(y, BOARD_HEIGHT), k };
}

/** Wheel, drag and pinch in board coordinates. A drag never ends in a click on the board. */
export function usePanZoom(initialView: View = HOME) {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(initialView);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const travelled = useRef(0);

  const zoomAt = useCallback((factor: number, point?: { x: number; y: number }) => {
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor));
      // The root viewBox includes the camera. Inverting its CTM already gives a map point.
      const x = point?.x ?? (BOARD_WIDTH / 2 - v.x) / v.k;
      const y = point?.y ?? (BOARD_HEIGHT / 2 - v.y) / v.k;
      return clamp({ k, x: v.x + x * (v.k - k), y: v.y + y * (v.k - k) });
    });
  }, []);
  const toBoard = (clientX: number, clientY: number) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()) : undefined;
  };

  useEffect(() => {
    const element = svg.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (useDraftStore.getState().draggingCardId !== null) return;
      zoomAt(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), toBoard(event.clientX, event.clientY));
    };
    // React attaches wheel listeners as passive, which cannot stop the page from scrolling.
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const panBy = (dx: number, dy: number) => {
    const scale = svg.current?.getScreenCTM()?.a ?? 1;
    setView((v) => clamp({ ...v, x: v.x + dx * v.k / scale, y: v.y + dy * v.k / scale }));
  };
  const reset = () => setView(initialView);
  const handlers = {
    onKeyDown(event: React.KeyboardEvent<SVGSVGElement>) {
      if (event.ctrlKey || event.metaKey || event.altKey || useDraftStore.getState().draggingCardId !== null) return;
      switch (event.key) {
        case 'ArrowLeft': panBy(48, 0); break;
        case 'ArrowRight': panBy(-48, 0); break;
        case 'ArrowUp': panBy(0, 48); break;
        case 'ArrowDown': panBy(0, -48); break;
        case '+': case '=': zoomAt(1.35); break;
        case '-': zoomAt(1 / 1.35); break;
        case 'Home': reset(); break;
        default: return;
      }
      event.preventDefault();
    },
    onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
      if (useDraftStore.getState().draggingCardId !== null || event.button !== 0) return;
      if (pointers.current.size === 0) {
        dragged.current = false;
        travelled.current = 0;
      }
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
      const last = pointers.current.get(event.pointerId);
      if (!last || useDraftStore.getState().draggingCardId !== null) return;
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      travelled.current += Math.hypot(dx, dy);
      const others = [...pointers.current].filter(([id]) => id !== event.pointerId);
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!dragged.current && travelled.current < DRAG_THRESHOLD) return;
      if (!dragged.current) {
        dragged.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const other = others[0]?.[1];
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
        if (before > 0) zoomAt(after / before, toBoard((event.clientX + other.x) / 2, (event.clientY + other.y) / 2));
        return;
      }
      panBy(dx, dy);
    },
    onPointerUp: (event: React.PointerEvent) => void pointers.current.delete(event.pointerId),
    onPointerCancel: (event: React.PointerEvent) => void pointers.current.delete(event.pointerId),
    onPointerLeave: (event: React.PointerEvent) => {
      if (!dragged.current) pointers.current.delete(event.pointerId);
    },
    onClickCapture(event: React.MouseEvent) {
      if (dragged.current) event.stopPropagation();
    },
  };
  return { svg, view, handlers, zoomIn: () => zoomAt(1.35), zoomOut: () => zoomAt(1 / 1.35), reset };
}

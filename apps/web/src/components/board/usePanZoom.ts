import { useCallback, useEffect, useRef, useState } from 'react';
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
export function usePanZoom() {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(HOME);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const travelled = useRef(0);

  const zoomAt = useCallback((factor: number, point?: { x: number; y: number }) => {
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor));
      const p = point ?? { x: BOARD_WIDTH / 2, y: BOARD_HEIGHT / 2 };
      return clamp({ k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k });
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
      zoomAt(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), toBoard(event.clientX, event.clientY));
    };
    // React attaches wheel listeners as passive, which cannot stop the page from scrolling.
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const handlers = {
    onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
      if (event.button !== 0) return;
      if (pointers.current.size === 0) {
        dragged.current = false;
        travelled.current = 0;
      }
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
      const last = pointers.current.get(event.pointerId);
      if (!last) return;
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
      const scale = svg.current?.getScreenCTM()?.a ?? 1;
      setView((v) => clamp({ ...v, x: v.x + dx / scale, y: v.y + dy / scale }));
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
  return { svg, view, handlers, zoomIn: () => zoomAt(1.35), zoomOut: () => zoomAt(1 / 1.35), reset: () => setView(HOME) };
}

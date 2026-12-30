import { CardFace } from './CardFace';
import type { CardDrag } from './useCardDrag';

const WIDTH = 118;
const HEIGHT = 170;
const INSET = 8;
/** Between the card and what is under the pointer, or the town it would land in. */
const GAP = 22;

/** The card in hand, leaning with the pointer. Where it would land is shown by that place itself. */
export function DragCardOverlay({ drag }: { drag: CardDrag }) {
  const { card, x, y, avoid } = drag;
  // What the leaning card really covers, corner to corner.
  const bounds = (degrees: number) => {
    const angle = Math.abs(degrees) * Math.PI / 180;
    return { w: WIDTH * Math.cos(angle) + HEIGHT * Math.sin(angle), h: HEIGHT * Math.cos(angle) + WIDTH * Math.sin(angle) };
  };
  const { innerWidth, innerHeight } = window;
  const widest = bounds(12);
  const nearEdge = x < widest.w + INSET || x > innerWidth - widest.w - INSET || y < widest.h + INSET || y > innerHeight - widest.h - INSET;
  const tilt = nearEdge ? Math.max(-6, Math.min(6, drag.tilt)) : drag.tilt;
  const { w, h } = bounds(tilt);
  // It hangs beside the pointer, and beside the whole town while a site there would take it.
  const right = Math.max(x, avoid?.right ?? x) + GAP;
  const left = Math.min(x, avoid?.left ?? x) - GAP - w;
  const boxX = right + w + INSET <= innerWidth ? right : left;
  const boxY = y - h * 0.76;
  const within = (at: number, size: number, limit: number) => Math.max(INSET, Math.min(limit - size - INSET, at));
  // Room is kept for the furthest it can lean, so no corner leaves the screen while it swings back.
  const cx = within(boxX + (w - widest.w) / 2, widest.w, innerWidth) + (widest.w - WIDTH) / 2;
  const cy = within(boxY + (h - widest.h) / 2, widest.h, innerHeight) + (widest.h - HEIGHT) / 2;
  return (
    <div className="drag-ghost pointer-events-none fixed top-0 left-0 z-40" data-testid="drag-card-ghost" aria-hidden
      style={{ transform: `translate3d(${cx}px, ${cy}px, 0)` }}>
      <div className="drag-face size-full" style={{ transform: `rotate(${tilt}deg)` }}>
        <CardFace card={card} />
      </div>
    </div>
  );
}

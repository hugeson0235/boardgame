import { CardFace } from './CardFace';
import type { CardDrag } from './useCardDrag';

/** The card in hand, leaning with the pointer. Where it would land is shown by that place itself. */
export function DragCardOverlay({ drag }: { drag: CardDrag }) {
  const { card, x, y, tilt } = drag;
  // Offset the face to leave the slot under the pointer visible, even near the top edge.
  const left = Math.max(12, Math.min(window.innerWidth - 116, x + (x > window.innerWidth - 170 ? -132 : 26)));
  const top = Math.max(12, Math.min(window.innerHeight - 164, y - 130));
  return (
    <div className="drag-ghost pointer-events-none fixed top-0 left-0 z-40" data-testid="drag-card-ghost" aria-hidden
      style={{ transform: `translate3d(${left}px, ${top}px, 0)` }}>
      <div className="drag-face size-full" style={{ transform: `rotate(${tilt}deg)` }}>
        <CardFace card={card} />
      </div>
    </div>
  );
}

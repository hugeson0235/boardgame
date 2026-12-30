import { BUILD_LOCATIONS } from '@boardgame/game-brass-birmingham';
import { useDraftStore } from '../../store/draftStore';
import type { Table } from '../../store/gameStore';
import { LEGAL } from './BoardSvg';
import { BOXES, SLOT, slotOffset } from './geometry';

/**
 * Lights every slot the hovered card could build in. It subscribes on its own, so sweeping across
 * the hand never redraws the map beneath it.
 */
export function CardPreview({ table }: { table: Table }) {
  const activeCardId = useDraftStore((s) => s.draggingCardId ?? s.hoveredCardId);
  const dragging = useDraftStore((s) => s.draggingCardId !== null);
  const dropSlotId = useDraftStore((s) => s.dropSlotId);
  const owner = table.state.players.find((p) => p.id === table.handOwnerId);
  const card = table.handVisible ? owner?.hand.find((c) => c.id === activeCardId) : undefined;
  if (!card) return null;
  const slots = new Map(table.hints.builds
    .filter((b) => b.cardId === card.id)
    .map((b) => [`${b.locationId}:${b.slotIndex}`, b]));
  // The named city is outlined even when nothing can be built there, so it is easy to find.
  const city = card.type === 'location' ? BOXES[card.locationId] : null;
  return (
    <g pointerEvents="none" aria-hidden className="card-preview" data-testid="hover-preview" data-slots={slots.size}>
      {city && (
        <rect x={city.x - 5} y={city.y - 5} width={city.width + 10} height={city.height + 10} rx="7" fill="none" stroke="#ecd39a" strokeWidth="2.2" />
      )}
      {[...slots.values()].map(({ locationId, slotIndex }) => {
        const box = BOXES[locationId];
        const count = BUILD_LOCATIONS.find((l) => l.id === locationId)!.slots.length;
        const at = slotOffset(locationId, slotIndex, count);
        const under = dropSlotId === `${locationId}:${slotIndex}`;
        return (
          <g key={`${locationId}:${slotIndex}`} transform={`translate(${box.x + at.x} ${box.y + at.y})`} className={dragging ? undefined : 'lantern'}>
            <rect x="-5" y="-5" width={SLOT + 10} height={SLOT + 10} rx="9" fill="none" stroke={LEGAL.halo} strokeWidth="7" opacity="0.38" />
            <rect x="-2" y="-2" width={SLOT + 4} height={SLOT + 4} rx="6" fill={LEGAL.halo} fillOpacity={under ? 0.34 : 0.1} stroke={LEGAL.ring} strokeWidth="2.6" />
            {under && (
              <g className="drop-ring" fill="none">
                <rect x="-11" y="-11" width={SLOT + 22} height={SLOT + 22} rx="14" stroke={LEGAL.halo} strokeWidth="9" opacity="0.5" />
                <rect x="-6" y="-6" width={SLOT + 12} height={SLOT + 12} rx="9" stroke="#d9ffe5" strokeWidth="3" />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

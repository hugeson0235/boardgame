import { BUILD_LOCATIONS } from '@boardgame/game-brass-birmingham';
import { useDraftStore } from '../../store/draftStore';
import type { Table } from '../../store/gameStore';
import { BOXES, SLOT, slotOffset } from './geometry';

/**
 * Lights every slot the hovered card could build in. It subscribes on its own, so sweeping across
 * the hand never redraws the map beneath it.
 */
export function CardPreview({ table }: { table: Table }) {
  const hoveredCardId = useDraftStore((s) => s.hoveredCardId);
  const owner = table.state.players.find((p) => p.id === table.handOwnerId);
  const card = table.handVisible ? owner?.hand.find((c) => c.id === hoveredCardId) : undefined;
  if (!card) return null;
  const slots = new Map(table.hints.builds
    .filter((b) => b.cardId === card.id)
    .map((b) => [`${b.locationId}:${b.slotIndex}`, b]));
  // The named city is outlined even when nothing can be built there, so it is easy to find.
  const city = card.type === 'location' ? BOXES[card.locationId] : null;
  return (
    <g pointerEvents="none" aria-hidden className="card-preview" data-testid="hover-preview" data-slots={slots.size}>
      {city && (
        <rect x={city.x - 5} y={city.y - 5} width={city.width + 10} height={city.height + 10} rx="10" fill="none" stroke="var(--glow)" strokeWidth="4" />
      )}
      {[...slots.values()].map(({ locationId, slotIndex }) => {
        const box = BOXES[locationId];
        const count = BUILD_LOCATIONS.find((l) => l.id === locationId)!.slots.length;
        const at = slotOffset(locationId, slotIndex, count);
        return (
          <g key={`${locationId}:${slotIndex}`} transform={`translate(${box.x + at.x} ${box.y + at.y})`} className="lantern">
            <rect x="-9" y="-9" width={SLOT + 18} height={SLOT + 18} rx="12" fill="none" stroke="var(--glow)" strokeWidth="9" opacity="0.45" />
            <rect x="-3" y="-3" width={SLOT + 6} height={SLOT + 6} rx="6" fill="url(#lantern)" fillOpacity="0.6" stroke="var(--glow)" strokeWidth="4" />
          </g>
        );
      })}
    </g>
  );
}

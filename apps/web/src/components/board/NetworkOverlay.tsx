import { memo, useId } from 'react';
import { BUILD_LOCATIONS, type BrassState, type LinkId, type LocationId } from '@boardgame/game-brass-birmingham';
import { playerColor } from '../../lib/colors';
import { computeNetworkOverlay, type NetworkOverlayMode } from '../../lib/networkReach';
import { BOXES, CAPSULE, LINK_SHAPES, MAP_HEIGHT, MAP_WIDTH, RIBBON, SLOT, slotOffset, tokenTransform } from './geometry';
import '../../styles/network-playback.css';

type FocusTarget = { kind: 'city'; locationId: LocationId } | { kind: 'link'; linkId: LinkId };

interface NetworkOverlayProps {
  state: BrassState;
  playerId: string | null;
  mode: NetworkOverlayMode;
  focusTarget?: FocusTarget | null;
}

const OFFSET = 4;
/**
 * The outline of a place, a hand's breadth outside it. It follows the rows of sockets, so over three of them it
 * steps in around the one on top, and a trading post keeps its plain rectangle.
 */
function outlineOf(id: LocationId): string {
  const box = BOXES[id];
  const place = BUILD_LOCATIONS.find((location) => location.id === id);
  const left = box.x - OFFSET;
  const right = box.x + box.width + OFFSET;
  const top = box.y - OFFSET;
  const bottom = box.y + box.height + OFFSET;
  const r = 6;
  if (!place) return `M${left + r} ${top}H${right - r}q${r} 0 ${r} ${r}V${bottom - r}q0 ${r}-${r} ${r}H${left + r}q-${r} 0-${r}-${r}V${top + r}q0-${r} ${r}-${r}z`;
  const count = place.slots.length;
  const sockets = place.slots.map((_, i) => slotOffset(place.id, i, count));
  const named = 'region' in place;
  // One rectangle per row, from the top down, and the ribbon last where the town has one.
  const rows = [...new Set(sockets.map(({ y }) => y))].sort((a, b) => a - b).map((y) => {
    const row = sockets.filter((at) => at.y === y).map(({ x }) => x);
    return { x0: box.x + Math.min(...row) - OFFSET, x1: box.x + Math.max(...row) + SLOT + OFFSET, y0: box.y + y - OFFSET, y1: box.y + y + SLOT + OFFSET };
  });
  if (named) rows.push({ x0: left, x1: right, y0: box.y + box.height - RIBBON + 3 - OFFSET, y1: bottom });
  const merged: typeof rows = [];
  for (const row of rows) {
    const above = merged.at(-1);
    if (above && Math.abs(above.x0 - row.x0) < 1.5) above.y1 = row.y1;
    else merged.push({ ...row });
  }
  // Down the right side and back up the left. A wider row begins at its own top, a narrower one where the row above ends.
  const edge = merged.map((row, i) => ({
    ...row,
    from: i === 0 ? row.y0 : row.x1 > merged[i - 1]!.x1 ? row.y0 : merged[i - 1]!.y1,
    to: i === merged.length - 1 ? row.y1 : merged[i + 1]!.x1 > row.x1 ? merged[i + 1]!.y0 : row.y1,
  }));
  const down = edge.map(({ x1, from, to }) => `L${x1} ${from}L${x1} ${to}`).join('');
  const up = edge.toReversed().map(({ x0, from, to }) => `L${x0} ${to}L${x0} ${from}`).join('');
  return `M${edge[0]!.x0} ${edge[0]!.from}${down}${up}z`;
}
const OUTLINES = new Map((Object.keys(BOXES) as LocationId[]).map((id) => [id, outlineOf(id)]));

function FocusReticle({ target }: { target: FocusTarget }) {
  const link = target.kind === 'link' && LINK_SHAPES.find((s) => s.id === target.linkId);
  const box = target.kind === 'city' ? BOXES[target.locationId] : null;
  if (!box && !link) return null;
  // Around a town the reticle hugs its sockets; around a route, the token itself.
  const shape = (props: { stroke: string; strokeWidth: number; className?: string }) => (link
    ? <rect x={-CAPSULE.width / 2 - 5} y={-CAPSULE.height / 2 - 5} width={CAPSULE.width + 10} height={CAPSULE.height + 10} rx={CAPSULE.height / 2 + 5} {...props} />
    : <path d={OUTLINES.get((target as Extract<FocusTarget, { kind: 'city' }>).locationId)} strokeLinejoin="round" {...props} />);
  return (
    <g transform={link ? tokenTransform(link) : undefined} data-testid="turn-focus-reticle">
      {shape({ stroke: '#ffcf5c', strokeWidth: 5, className: 'turn-focus-pulse' })}
      {shape({ stroke: '#321b06', strokeWidth: 5.5 })}
      {shape({ stroke: '#ffd873', strokeWidth: 2.4 })}
    </g>
  );
}

const Highlights = memo(function Highlights({ state, playerId, mode }: Omit<NetworkOverlayProps, 'focusTarget'>) {
  const maskId = useId();
  const { activeLinks, activeLocations, reachableMerchants } = computeNetworkOverlay(state, playerId, mode);
  const merchants: ReadonlySet<LocationId> = reachableMerchants;
  const coal = mode === 'coal';
  const player = state.players.find((p) => p.id === playerId);
  const line = coal ? '#ffa22b' : player ? playerColor(player.color) : '#f4ce7d';
  const links = LINK_SHAPES.filter(({ id }) => activeLinks.has(id));
  const locations = [...new Set([...activeLocations, ...reachableMerchants])];
  // Punch out the active sites from a veil that extends past the playable area at overview zoom.
  const cutouts = locations.map((id) => OUTLINES.get(id)!);
  return (
    <>
      <path fillRule="evenodd" fill="#09101b" opacity="0.16"
        d={`M-5000 -5000H6500V6500H-5000Z${cutouts.join('')}`} />
      {links.length > 0 && (
        <>
          {/* Keep the owner's transport token and the city sockets visible at every layer order. */}
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT}>
            <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="white" />
            {locations.map((id) => <path key={id} d={OUTLINES.get(id)} fill="black" />)}
            {links.map((link) => (
              <rect key={link.id} transform={tokenTransform(link)} x={-CAPSULE.width / 2} y={-CAPSULE.height / 2}
                width={CAPSULE.width} height={CAPSULE.height} rx={CAPSULE.height / 2} fill="black" />
            ))}
          </mask>
          <g mask={`url(#${maskId})`} strokeLinecap="round" strokeLinejoin="round">
            {links.map(({ id, path, branch }) => {
              const route = path + (branch ?? '');
              return (
                <g key={id} data-network-link={id}>
                  <path d={route} stroke={line} strokeWidth="18" opacity="0.26" />
                  <path d={route} stroke="#e2c993" strokeWidth="9" />
                  <path d={route} stroke={line} strokeWidth="6.4" />
                  {coal && <path className="network-coal-pulse" d={route} stroke="#fff3b7"
                    strokeWidth="4" strokeDasharray="9 20" />}
                </g>
              );
            })}
          </g>
        </>
      )}
      {locations.map((id) => (
        <g key={id} className="network-halo" data-network-site={id} data-merchant={merchants.has(id)} strokeLinejoin="round">
          <path d={OUTLINES.get(id)} stroke="currentColor" strokeWidth="6" opacity="0.3" />
          <path d={OUTLINES.get(id)} stroke="currentColor" strokeWidth="2" />
        </g>
      ))}
    </>
  );
});

export function NetworkOverlay({ state, playerId, mode, focusTarget }: NetworkOverlayProps) {
  return (
    <g fill="none" pointerEvents="none" aria-hidden="true" data-testid="network-overlay" data-mode={mode}>
      {mode !== 'off' && <Highlights state={state} playerId={playerId} mode={mode} />}
      {focusTarget && <FocusReticle key={focusTarget.kind === 'city' ? focusTarget.locationId : focusTarget.linkId}
        target={focusTarget} />}
    </g>
  );
}

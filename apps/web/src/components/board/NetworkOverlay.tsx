import { memo, useId } from 'react';
import type { BrassState, LinkId, LocationId } from '@boardgame/game-brass-birmingham';
import { playerColor } from '../../lib/colors';
import { computeNetworkOverlay, type NetworkOverlayMode } from '../../lib/networkReach';
import { BOARD_HEIGHT, BOARD_WIDTH, BOXES, LINK_SHAPES } from './geometry';
import '../../styles/network-playback.css';

type FocusTarget = { kind: 'city'; locationId: LocationId } | { kind: 'link'; linkId: LinkId };

interface NetworkOverlayProps {
  state: BrassState;
  playerId: string | null;
  mode: NetworkOverlayMode;
  focusTarget?: FocusTarget | null;
}

function FocusReticle({ target }: { target: FocusTarget }) {
  const link = target.kind === 'link' && LINK_SHAPES.find((s) => s.id === target.linkId);
  const box = target.kind === 'city' ? BOXES[target.locationId] : null;
  if (!box && !link) return null;
  const x = link ? link.mid.x : box!.cx;
  const y = link ? link.mid.y : box!.cy;
  const w = link ? 32 : box!.width / 2 + 12;
  const h = link ? 22 : box!.height / 2 + 12;
  return (
    <g transform={`translate(${x} ${y}) rotate(${link ? link.angle : 0})`} data-testid="turn-focus-reticle">
      <rect className="turn-focus-pulse" x={-w} y={-h} width={2 * w} height={2 * h} rx="12"
        stroke="#ffcf5c" strokeWidth="5" />
      <rect x={-w} y={-h} width={2 * w} height={2 * h} rx="10" stroke="#321b06" strokeWidth="5" />
      <rect x={-w} y={-h} width={2 * w} height={2 * h} rx="10" stroke="#ffcf5c" strokeWidth="2.5" />
      {[-1, 1].flatMap((sx) => [-1, 1].map((sy) => (
        <path key={`${sx},${sy}`} transform={`scale(${sx} ${sy})`}
          d={`M${w - 15} ${h}h5q10 0 10-10v-5`} stroke="#fff7cf" strokeWidth="4" strokeLinecap="round" />
      )))}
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
  const cutouts = locations.map((id) => {
    const { x, y, width, height } = BOXES[id];
    return `M${x - 4} ${y - 4}h${width + 8}v${height + 8}h-${width + 8}Z`;
  });
  return (
    <>
      <path fillRule="evenodd" fill="#09101b" opacity="0.23"
        d={`M-4096 -4096H4096V4096H-4096Z${cutouts.join('')}`} />
      {links.length > 0 && (
        <>
          {/* Keep the owner's transport token and the city sockets visible at every layer order. */}
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={BOARD_WIDTH} height={BOARD_HEIGHT}>
            <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="white" />
            {locations.map((id) => {
              const { x, y, width, height } = BOXES[id];
              return <rect key={id} x={x} y={y} width={width} height={height} fill="black" />;
            })}
            {links.map(({ id, mid, angle }) => (
              <rect key={id} transform={`translate(${mid.x} ${mid.y}) rotate(${angle})`}
                x="-24" y="-14" width="48" height="28" rx="5" fill="black" />
            ))}
          </mask>
          <g mask={`url(#${maskId})`} strokeLinecap="round" strokeLinejoin="round">
            {links.map(({ id, path, branch }) => {
              const route = path + (branch ?? '');
              return (
                <g key={id} data-network-link={id}>
                  <path d={route} stroke={line} strokeWidth="25" opacity="0.35" />
                  <path d={route} stroke="#ffdf88" strokeWidth="14" />
                  <path d={route} stroke={line} strokeWidth="10" />
                  {coal && <path className="network-coal-pulse" d={route} stroke="#fff3b7"
                    strokeWidth="4" strokeDasharray="9 20" />}
                </g>
              );
            })}
          </g>
        </>
      )}
      {locations.map((id) => {
        const { x, y, width, height } = BOXES[id];
        const frame = { x: x - 6, y: y - 6, width: width + 12, height: height + 12, rx: 12 };
        return (
          <g key={id} className="network-halo" data-network-site={id} data-merchant={merchants.has(id)}>
            <rect {...frame} stroke="currentColor" strokeWidth="15" opacity="0.24" />
            <rect {...frame} stroke="#1c170e" strokeWidth="6.5" />
            <rect {...frame} stroke="currentColor" strokeWidth="3.5" />
          </g>
        );
      })}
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

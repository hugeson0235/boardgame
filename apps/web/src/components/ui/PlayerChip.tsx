import { inkOn, playerColor } from '../../lib/colors';

/** A player-colored medallion with an initial, so color is never the only cue. */
export function Medallion({ color, name, size = 28 }: { color: string; name: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="display inline-flex shrink-0 items-center justify-center rounded-full border-2 border-brass leading-none"
      style={{ width: size, height: size, fontSize: size * 0.45, background: playerColor(color), color: inkOn(color) }}
    >
      {/* "Player 1" and "Player 2" differ only in their number. */}
      {/ (\d)$/.exec(name)?.[1] ?? [...name.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  );
}

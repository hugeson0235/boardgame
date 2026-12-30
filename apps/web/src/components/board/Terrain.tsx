import { memo, type CSSProperties, type RefObject } from 'react';
import { useUiStore } from '../../store/uiStore';
import { MAP_CENTER } from './geometry';

/*
 * The county under the routes, with cloud closing in around it. Both are pictures that
 * apps/web/tools/paint_county.py paints from the towns in geometry.ts.
 *
 * They lie below the board and not in it. Inside the SVG they would be scaled anew at every redraw,
 * while here each is one layer on the graphics card that the camera only moves.
 */
interface Picture { width: number; height: number; /** How many map units it spans. */ span: number }
const LAND: Picture = { width: 2660, height: 2100, span: 1900 };
/** Far wider than the world, so that no screen shape shows where the cloud ends. */
const SKY: Picture = { width: 1400, height: 1247, span: 4200 };

/** Laid out at its own size, so that it is kept at full sharpness, and then scaled to map units. */
const spread = ({ width, height, span }: Picture): CSSProperties => {
  const scale = span / width;
  return { transform: `translate(${MAP_CENTER.x - span / 2}px, ${MAP_CENTER.y - (height * scale) / 2}px) scale(${scale})` };
};
const LAND_PLACE = spread(LAND);
const SKY_PLACE = spread(SKY);

/** `ground` is in map units. `usePanZoom` moves it along with the board. */
export const Terrain = memo(function Terrain({ ground }: { ground: RefObject<HTMLDivElement | null> }) {
  const theme = useUiStore((s) => s.theme);
  return (
    <div ref={ground} aria-hidden className="board-ground">
      <img src={`/assets/county-${theme}.webp`} width={LAND.width} height={LAND.height} style={LAND_PLACE} alt="" draggable={false} />
      <img src={`/assets/mist-${theme}.webp`} width={SKY.width} height={SKY.height} className="board-mist" style={SKY_PLACE} alt="" draggable={false} />
    </div>
  );
});

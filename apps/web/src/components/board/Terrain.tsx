import { memo, useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { assetUrl } from '../../lib/assets';
import { useUiStore, type Theme } from '../../store/uiStore';
import { MAP_CENTER } from './geometry';

/*
 * The county under the routes, with cloud closing in around it. Both are pictures that
 * apps/web/tools/paint_county.py paints from the towns in geometry.ts.
 *
 * They lie below the board and not in it. Inside the SVG they would be scaled anew at every redraw,
 * while here each is one layer on the graphics card that the camera only moves.
 */
interface Picture {
  /** In pixels. */
  width: number; height: number;
  /** How much of the map it spans, as `LAND` and `SKY` in paint_county.py. */
  across: number; down: number;
}
const LAND: Picture = { width: 2660, height: 2100, across: 1900, down: 1500 };
/** Far wider than the world, so that no screen shape shows where the cloud ends. */
const SKY: Picture = { width: 1400, height: 1247, across: 4200, down: 3740 };

/** Laid out at its own size, so that it is kept at full sharpness, and then scaled to map units. */
const spread = ({ width, height, across, down }: Picture): CSSProperties => ({
  transform: `translate(${MAP_CENTER.x - across / 2}px, ${MAP_CENTER.y - down / 2}px) scale(${across / width}, ${down / height})`,
});
const LAND_PLACE = spread(LAND);
const SKY_PLACE = spread(SKY);

const landOf = (theme: Theme) => assetUrl(`assets/county-${theme}.webp`);
const skyOf = (theme: Theme) => assetUrl(`assets/mist-${theme}.webp`);
const decoded = (src: string) => {
  const image = new Image();
  image.src = src;
  return image.decode();
};

/** The theme whose pictures are up. It changes once both of the next pair can be drawn, and stays if they cannot be had. */
function useShownTheme(): Theme {
  const theme = useUiStore((s) => s.theme);
  const [shown, setShown] = useState(theme);
  useEffect(() => {
    if (theme === shown) return;
    let isStale = false;
    Promise.all([landOf(theme), skyOf(theme)].map(decoded)).then(
      () => { if (!isStale) setShown(theme); },
      () => undefined,
    );
    return () => { isStale = true; };
  }, [theme, shown]);
  return shown;
}

/** `ground` is in map units. `usePanZoom` moves it along with the board. */
export const Terrain = memo(function Terrain({ ground }: { ground: RefObject<HTMLDivElement | null> }) {
  const theme = useShownTheme();
  return (
    <>
      {/* What lies past the cloud has its color, and so belongs to the same pair of pictures. */}
      <div aria-hidden className="board-world" data-theme={theme} />
      <div ref={ground} aria-hidden className="board-ground">
        <img src={landOf(theme)} width={LAND.width} height={LAND.height} style={LAND_PLACE} alt="" decoding="sync" draggable={false} />
        <img src={skyOf(theme)} width={SKY.width} height={SKY.height} className="board-mist" style={SKY_PLACE} alt="" decoding="sync" draggable={false} />
      </div>
    </>
  );
});

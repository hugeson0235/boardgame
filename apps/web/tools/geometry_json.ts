/** Prints where the towns and routes lie, for paint_county.py: `npx tsx apps/web/tools/geometry_json.ts`. */
import { BOXES, LINK_SHAPES } from '../src/components/board/geometry';

console.log(JSON.stringify({
  boxes: BOXES,
  // Where the barge or engine of each route lies.
  tokens: LINK_SHAPES.map(({ mid, angle, scale }) => ({ x: mid.x, y: mid.y, angle, scale })),
  routes: LINK_SHAPES.map(({ points }) => points.filter((_, i) => i % 5 === 0 || i === points.length - 1).map(({ x, y }) => [Math.round(x), Math.round(y)])),
}));
